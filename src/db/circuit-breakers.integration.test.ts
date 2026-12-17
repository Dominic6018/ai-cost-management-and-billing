import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ReserveRequest } from "@/lib/budget-reservations";
import { parseEnv } from "@/lib/env";
import type { UsageInput } from "@/lib/usage";
import { endReservation, reserveBudget } from "./budget-reservations";
import { runCircuitAlerts } from "./circuit-alerts";
import {
  BREAKER_ACTOR,
  listBreakers,
  resetBreaker,
  saveBreakerSettings,
} from "./circuit-breakers";
import {
  auditLog,
  circuitBreakers,
  DEFAULT_ORGANIZATION_ID,
  modelPricing,
  projects,
} from "./schema";
import { recordUsage } from "./usage";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
const url = parseEnv().DATABASE_URL;
const client = postgres(url, { max: 10, onnotice: () => {} });
const db = drizzle(client);

const model = `it-breaker-${randomUUID()}`;
const own = { organizationId: DEFAULT_ORGANIZATION_ID };
const admin = { userId: null, label: "admin@example.com", ...own };
const made: string[] = [];
let priceId: string;

beforeAll(async () => {
  const [price] = await db
    .insert(modelPricing)
    .values({
      provider: "other",
      model,
      inputPerMTokUsd: "1",
      outputPerMTokUsd: "1",
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
    })
    .returning();
  priceId = price.id;
});

afterAll(async () => {
  if (made.length > 0) {
    // The breaker's and the run's audit entries name the project.
    const entries = await db.select().from(auditLog);
    const ids = entries
      .filter((e) => made.includes(String(e.details?.projectId)))
      .map((e) => e.id);
    if (ids.length > 0) {
      await db.delete(auditLog).where(inArray(auditLog.id, ids));
    }
    await db.delete(projects).where(inArray(projects.id, made));
  }
  await db.delete(modelPricing).where(eq(modelPricing.id, priceId));
  await client.end();
});

/** A project with a $100 monthly budget and the breaker as given. */
async function project(
  breaker: Partial<typeof projects.$inferInsert>,
): Promise<string> {
  const [row] = await db
    .insert(projects)
    .values({
      name: "Breaker test",
      slug: `it-${randomUUID()}`,
      monthlyBudgetUsd: "100.00",
      breakerMode: "enforce",
      breakerWindowSeconds: 60,
      breakerCooldownSeconds: 60,
      ...breaker,
    })
    .returning();
  made.push(row.id);
  return row.id;
}

const step = (
  key: string,
  ids: { runId?: string; customerId?: string },
  usd = "0.10",
): ReserveRequest => ({
  reservationId: key,
  estimateMicros: BigInt(Math.round(Number(usd) * 1e6)),
  ttlSeconds: 600,
  ...ids,
});

/** $0.10 of usage: 100,000 input tokens at $1 per million. */
const usage = (projectId: string, runId: string, reservationId: string) =>
  ({
    projectId,
    provider: "other",
    model,
    inputTokens: 100_000,
    outputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteInputTokens: 0,
    cacheWrite1hInputTokens: 0,
    serviceTier: "standard",
    webSearchRequests: 0,
    audioInputTokens: 0,
    cachedAudioInputTokens: 0,
    audioOutputTokens: 0,
    imageInputTokens: 0,
    cachedImageInputTokens: 0,
    imageOutputTokens: 0,
    occurredAt: new Date(),
    runId,
    reservationId,
  }) satisfies UsageInput;

const breakerOf = async (projectId: string) =>
  db
    .select()
    .from(circuitBreakers)
    .where(eq(circuitBreakers.projectId, projectId));

/** Resolves with the promise, or rejects if it takes longer than `ms`. */
function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`still waiting after ${ms} ms`)), ms),
    ),
  ]);
}

/** Thrown to roll back a test's transaction once it has checked what it needs. */
class Rollback extends Error {}
const rolledBack = (error: unknown) => {
  if (!(error instanceof Rollback)) throw error;
};

describe("circuit breaker", () => {
  it("stops a runaway agent long before its budget is gone", async () => {
    // $1 a minute per run; the month allows $100.
    const id = await project({ breakerMaxWindowSpendUsd: "1.00" });
    let spent = 0;
    let refusedAt = 0;
    for (let i = 1; i <= 50; i++) {
      const r = await reserveBudget(db, id, step(`s${i}`, { runId: "agent" }));
      if (!(r.ok && r.decision.allowed)) {
        refusedAt = i;
        expect(r.ok && r.decision.reasons).toEqual(["circuit_open"]);
        expect(r.ok && r.decision.circuit).toMatchObject({
          scope: "run",
          key: "agent",
          state: "open",
          tripped: ["window_spend"],
        });
        break;
      }
      await recordUsage(db, usage(id, "agent", `s${i}`));
      spent++;
    }
    expect(refusedAt).toBe(11);
    expect(spent).toBe(10); // $1.00 of the $100 budget.

    // It stays open for every later step, and says why.
    const again = await reserveBudget(db, id, step("s99", { runId: "agent" }));
    expect(again.ok && again.decision.reasons).toEqual(["circuit_open"]);
    const [row] = await breakerOf(id);
    expect(row).toMatchObject({
      scope: "run",
      scopeKey: "agent",
      state: "open",
      mode: "enforce",
      trips: 1,
      reasons: ["window_spend"],
      evidence: {
        windowSpendUsd: "1.000000",
        estimateUsd: "0.100000",
        maxWindowSpendUsd: "1.000000",
      },
    });
    const opened = await db
      .select()
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, "circuit.opened"),
          eq(auditLog.target, "agent"),
        ),
      );
    expect(opened.filter((e) => e.details?.projectId === id)).toHaveLength(1);
    expect(opened[0].actorLabel).toBe(BREAKER_ACTOR);

    // Another run, and another customer, carry on.
    const other = await reserveBudget(db, id, step("o1", { runId: "calm" }));
    expect(other.ok && other.decision.allowed).toBe(true);
    const customer = await reserveBudget(
      db,
      id,
      step("o2", { customerId: "cus_ok" }),
    );
    expect(customer.ok && customer.decision.allowed).toBe(true);

    // After a restart (a new connection pool), it's still open.
    const fresh = postgres(url, { max: 1, onnotice: () => {} });
    try {
      const r = await reserveBudget(
        drizzle(fresh),
        id,
        step("s100", { runId: "agent" }),
      );
      expect(r.ok && r.decision.reasons).toEqual(["circuit_open"]);
    } finally {
      await fresh.end();
    }
  });

  it("agrees across concurrent instances: trips once, holds no more than allowed", async () => {
    const id = await project({ breakerMaxWindowRequests: 5 });
    // Two pools stand for two instances of the app.
    const second = postgres(url, { max: 10, onnotice: () => {} });
    try {
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          reserveBudget(i % 2 ? drizzle(second) : db, id, step(`c${i}`, {})),
        ),
      );
      expect(results.filter((r) => r.ok && r.reservation)).toHaveLength(5);
      const rows = await breakerOf(id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ scope: "project", trips: 1 });
    } finally {
      await second.end();
    }
  });

  it("lets one probe through after the cooldown, and closes once it's done", async () => {
    const id = await project({ breakerMaxWindowRequests: 2 });
    const t0 = new Date(Date.now() - 10 * 60_000);
    const at = (s: number) => new Date(t0.getTime() + s * 1000);
    const run = { runId: "probe" };
    await reserveBudget(db, id, step("p1", run), at(0));
    await reserveBudget(db, id, step("p2", run), at(1));
    const tripped = await reserveBudget(db, id, step("p3", run), at(2));
    expect(tripped.ok && tripped.decision.reasons).toEqual(["circuit_open"]);
    // Within the cooldown: refused.
    const early = await reserveBudget(db, id, step("p4", run), at(61));
    expect(early.ok && early.decision.reasons).toEqual(["circuit_open"]);
    // After it, one probe goes through...
    const probe = await reserveBudget(db, id, step("p5", run), at(63));
    expect(probe.ok && probe.decision.allowed).toBe(true);
    expect(probe.ok && probe.decision.circuit?.state).toBe("half_open");
    // ...and nothing else while it's out.
    const waiting = await reserveBudget(db, id, step("p6", run), at(64));
    expect(waiting.ok && waiting.decision.reasons).toEqual(["circuit_probing"]);
    // The probe ends; the next step is within the limits, so it closes.
    await endReservation(db, {
      projectId: id,
      reservationId: "p5",
      status: "released",
      now: at(65),
    });
    const after = await reserveBudget(db, id, step("p7", run), at(66));
    expect(after.ok && after.decision.allowed).toBe(true);
    expect(after.ok && after.decision.circuit?.state).toBe("closed");
    const closed = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "circuit.closed"));
    expect(closed.filter((e) => e.details?.projectId === id)).toHaveLength(1);
  });

  it("only records in monitor mode", async () => {
    const id = await project({
      breakerMode: "monitor",
      breakerMaxStepUsd: "0.50",
    });
    const big = await reserveBudget(db, id, step("m1", {}, "0.75"));
    expect(big.ok && big.decision.allowed).toBe(true);
    expect(big.ok && big.decision.circuit).toMatchObject({
      mode: "monitor",
      state: "open",
      tripped: ["step_cost"],
    });
    expect((await breakerOf(id))[0]).toMatchObject({ mode: "monitor" });
  });

  it("does nothing while off", async () => {
    const id = await project({
      breakerMode: "off",
      breakerMaxStepUsd: "0.01",
    });
    const r = await reserveBudget(db, id, step("f1", {}, "5.00"));
    expect(r.ok && r.decision.allowed).toBe(true);
    expect(r.ok && r.decision.circuit).toBeUndefined();
    expect(await breakerOf(id)).toHaveLength(0);
  });

  it("is reset by an admin of its organization only, and notified once", async () => {
    const id = await project({ breakerMaxStepUsd: "0.50" });
    await reserveBudget(db, id, step("r1", { customerId: "cus_x" }, "1.00"));
    const [row] = await breakerOf(id);

    // One notification per opening, whatever runs again.
    const sent: string[] = [];
    const options = {
      config: { webhook: { url: "https://hooks.example.com/x" } },
      fetch: (async (_url: string, init?: RequestInit) => {
        sent.push(String(init?.body));
        return new Response("ok");
      }) as typeof fetch,
    };
    const first = await runCircuitAlerts(db, options);
    expect(
      first.filter((r) => r.alert.breaker.id === row.id).map((r) => r.outcome),
    ).toEqual(["sent"]);
    const body = JSON.parse(
      sent.find((s) => s.includes(row.id) || s.includes(id))!,
    );
    expect(body).toMatchObject({
      type: "circuit.opened",
      scope: "customer",
      scopeKey: "cus_x",
      reasons: ["step_cost"],
    });
    const second = await runCircuitAlerts(db, options);
    expect(second.filter((r) => r.alert.breaker.id === row.id)).toEqual([]);

    // Listed for its organization, not another.
    expect((await listBreakers(db, own)).some((b) => b.id === row.id)).toBe(
      true,
    );
    const elsewhere = { organizationId: randomUUID() };
    expect(
      (await listBreakers(db, elsewhere)).some((b) => b.id === row.id),
    ).toBe(false);
    expect(
      await resetBreaker(db, { ...admin, ...elsewhere }, elsewhere, row.id),
    ).toEqual({ ok: false, error: "not_found" });

    const reset = await resetBreaker(db, admin, own, row.id);
    expect(reset.ok && reset.breaker.state).toBe("closed");
    const next = await reserveBudget(
      db,
      id,
      step("r2", { customerId: "cus_x" }, "0.10"),
    );
    expect(next.ok && next.decision.allowed).toBe(true);
    expect(await resetBreaker(db, admin, own, row.id)).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("starts a fresh window when reset, for requests, holds and spend", async () => {
    const t0 = new Date(Date.now() - 10 * 60_000);
    const at = (s: number) => new Date(t0.getTime() + s * 1000);
    const run = { runId: "again" };
    const refused = ["circuit_open"];

    // Two reservations, or $0.20 held, is the most in a window.
    for (const limit of [
      { breakerMaxWindowRequests: 2 },
      { breakerMaxWindowSpendUsd: "0.20" },
    ]) {
      const id = await project(limit);
      await reserveBudget(db, id, step("a1", run), at(0));
      await reserveBudget(db, id, step("a2", run), at(1));
      const tripped = await reserveBudget(db, id, step("a3", run), at(2));
      expect(tripped.ok && tripped.decision.reasons).toEqual(refused);

      const [row] = await breakerOf(id);
      expect((await resetBreaker(db, admin, own, row.id, at(3))).ok).toBe(true);

      // A whole new allowance, and no more than that.
      for (const [key, s] of [
        ["a4", 4],
        ["a5", 5],
      ] as const) {
        const r = await reserveBudget(db, id, step(key, run), at(s));
        expect(r.ok && r.decision.allowed).toBe(true);
      }
      const again = await reserveBudget(db, id, step("a6", run), at(6));
      expect(again.ok && again.decision.reasons).toEqual(refused);
      const [after] = await breakerOf(id);
      expect(after).toMatchObject({
        state: "open",
        trips: 2,
        evidence: { windowRequests: 2, resetAt: at(3).toISOString() },
      });
    }

    // Recorded usage from before the reset doesn't count either.
    const id = await project({ breakerMaxWindowSpendUsd: "0.15" });
    await reserveBudget(db, id, step("u1", run), at(0));
    await recordUsage(db, {
      ...usage(id, "again", "u1"),
      occurredAt: at(1),
    });
    const tripped = await reserveBudget(db, id, step("u2", run), at(2));
    expect(tripped.ok && tripped.decision.reasons).toEqual(refused);
    const [row] = await breakerOf(id);
    await resetBreaker(db, admin, own, row.id, at(3));
    const next = await reserveBudget(db, id, step("u3", run), at(4));
    expect(next.ok && next.decision.allowed).toBe(true);
  });

  describe("across runs", () => {
    // The reported case: a limit of 5 requests and $1 per window, and 50
    // steps of $0.15 that each name a new run.
    const freshRuns = (id: string, ids: { customerId?: string }, n = 50) =>
      (async () => {
        const results = [];
        for (let i = 0; i < n; i++) {
          results.push(
            await reserveBudget(
              db,
              id,
              step(
                `fresh-${i}`,
                { runId: `r-${i}-${randomUUID()}`, ...ids },
                "0.15",
              ),
            ),
          );
        }
        return results;
      })();
    const allowed = (results: Awaited<ReturnType<typeof reserveBudget>>[]) =>
      results.filter((r) => r.ok && r.decision.allowed).length;
    const base = {
      breakerMaxWindowRequests: 5,
      breakerMaxWindowSpendUsd: "1.00",
    };

    it("stops new runs at the customer's limit", async () => {
      const id = await project({
        ...base,
        breakerCustomerMaxWindowRequests: 5,
      });
      const results = await freshRuns(id, { customerId: "cus_many" });
      expect(allowed(results)).toBe(5);
      const refused = results[5];
      expect(refused.ok && refused.decision.reasons).toEqual(["circuit_open"]);
      expect(refused.ok && refused.decision.circuit).toMatchObject({
        scope: "customer",
        key: "cus_many",
        state: "open",
      });
      // Another customer of the project isn't affected.
      const other = await reserveBudget(
        db,
        id,
        step("other", { runId: "o1", customerId: "cus_other" }, "0.15"),
      );
      expect(other.ok && other.decision.allowed).toBe(true);
    });

    it("stops new runs at the project's spend limit", async () => {
      const id = await project({
        ...base,
        breakerProjectMaxWindowSpendUsd: "1.00",
      });
      const results = await freshRuns(id, {});
      // $0.15 a step: six fit in $1.00, the seventh would pass it.
      expect(allowed(results)).toBe(6);
      const refused = results[6];
      expect(refused.ok && refused.decision.circuit).toMatchObject({
        scope: "project",
        key: "",
        state: "open",
        tripped: ["window_spend"],
      });
    });

    it("behaves as before without the new limits", async () => {
      const id = await project(base);
      expect(allowed(await freshRuns(id, { customerId: "cus_free" }))).toBe(50);
      expect(await breakerOf(id)).toEqual([]);
    });

    it("holds the project's limit under concurrent requests", async () => {
      const id = await project({ breakerProjectMaxWindowRequests: 5 });
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, i) =>
          reserveBudget(db, id, step(`c-${i}`, { runId: `cr-${i}` })),
        ),
      );
      expect(allowed(results)).toBe(5);
      const rows = await breakerOf(id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ scope: "project", trips: 1 });
    });

    it("refuses nothing in monitor mode, but records the trip", async () => {
      const id = await project({
        breakerMode: "monitor",
        breakerCustomerMaxWindowRequests: 2,
      });
      const results = await freshRuns(id, { customerId: "cus_watch" }, 4);
      expect(allowed(results)).toBe(4);
      const [row] = await breakerOf(id);
      expect(row).toMatchObject({
        scope: "customer",
        scopeKey: "cus_watch",
        mode: "monitor",
        state: "open",
      });
    });

    it("doesn't use up one scope's probe when another refuses", async () => {
      const t0 = new Date(Date.now() - 20 * 60_000);
      const at = (s: number) => new Date(t0.getTime() + s * 1000);
      const id = await project({
        breakerMaxWindowRequests: 1,
        breakerProjectMaxWindowRequests: 3,
      });
      const run = { runId: "probe-run" };
      // A 60-second window and cooldown. The run trips at its second step.
      await reserveBudget(db, id, step("p1", run), at(0));
      const tripped = await reserveBudget(db, id, step("p2", run), at(1));
      expect(tripped.ok && tripped.decision.circuit?.scope).toBe("run");
      // Other runs fill the project's window, then trip it.
      await reserveBudget(db, id, step("q1", { runId: "q1" }), at(2));
      await reserveBudget(db, id, step("q2", { runId: "q2" }), at(3));
      const full = await reserveBudget(
        db,
        id,
        step("q3", { runId: "q3" }),
        at(4),
      );
      expect(full.ok && full.decision.circuit?.scope).toBe("project");

      // After the cooldown the run would let a probe through, but the
      // project is still open: refused, and no hold is made.
      const blocked = await reserveBudget(db, id, step("p3", run), at(62));
      expect(blocked.ok && blocked.decision.reasons).toEqual(["circuit_open"]);
      expect(blocked.ok && blocked.reservation).toBeNull();
      // Once the project's cooldown is over too, the run's probe is still
      // there to use.
      const probe = await reserveBudget(db, id, step("p4", run), at(66));
      expect(probe.ok && probe.decision.allowed).toBe(true);
      expect(probe.ok && probe.reservation).not.toBeNull();
    });
  });

  describe("alerts", () => {
    /** A webhook destination that records what it's sent, or fails. */
    const destination = (fail = () => false) => {
      const sent: string[] = [];
      return {
        sent,
        options: {
          config: { webhook: { url: "https://hooks.example.com/x" } },
          fetch: (async (_url: string, init?: RequestInit) => {
            if (fail()) return new Response("down", { status: 503 });
            sent.push(String(init?.body));
            return new Response("ok");
          }) as typeof fetch,
        },
      };
    };
    const sentFor = (
      results: Awaited<ReturnType<typeof runCircuitAlerts>>,
      breakerId: string,
    ) =>
      results
        .filter((r) => r.alert.breaker.id === breakerId)
        .map((r) => r.outcome);
    const trip = async (customerId: string) => {
      const id = await project({ breakerMaxStepUsd: "0.50" });
      const result = await reserveBudget(
        db,
        id,
        step(`t-${customerId}`, { customerId }, "1.00"),
      );
      const [row] = await breakerOf(id);
      return { id, result, row };
    };

    it("says when a reservation opened a breaker, for an alert at once", async () => {
      const { id, result } = await trip("cus_now");
      expect(result.ok && result.breakerOpened).toBe(true);
      const next = await reserveBudget(
        db,
        id,
        step("again", { customerId: "cus_now" }, "0.10"),
      );
      // Still open: nothing new to tell.
      expect(next.ok && next.breakerOpened).toBe(false);
    });

    it("retries an alert that failed everywhere", async () => {
      const { row } = await trip("cus_retry");
      let down = true;
      const target = destination(() => down);
      expect(
        sentFor(await runCircuitAlerts(db, target.options), row.id),
      ).toEqual(["failed"]);
      down = false;
      expect(
        sentFor(await runCircuitAlerts(db, target.options), row.id),
      ).toEqual(["sent"]);
      expect(
        sentFor(await runCircuitAlerts(db, target.options), row.id),
      ).toEqual([]);
    });

    it("still tells of a breaker that closed again before it was sent", async () => {
      const { row } = await trip("cus_closed");
      expect((await resetBreaker(db, admin, own, row.id)).ok).toBe(true);
      const target = destination();
      expect(
        sentFor(await runCircuitAlerts(db, target.options), row.id),
      ).toEqual(["sent"]);
      const body = JSON.parse(
        target.sent.find((s) => s.includes(row.scopeKey))!,
      );
      expect(body).toMatchObject({
        type: "circuit.opened",
        scopeKey: "cus_closed",
        state: "closed",
      });
    });

    it("sends each opening once, however many runs race", async () => {
      const { row } = await trip("cus_race");
      const target = destination();
      const runs = await Promise.all(
        Array.from({ length: 5 }, () => runCircuitAlerts(db, target.options)),
      );
      expect(runs.flatMap((r) => sentFor(r, row.id))).toEqual(["sent"]);
    });
  });

  it("doesn't hold up usage while it's reset or its settings are saved", async () => {
    const id = await project({ breakerMaxStepUsd: "0.50" });
    await reserveBudget(db, id, step("big", { customerId: "cus_l" }, "1.00"));
    const [row] = await breakerOf(id);
    const store = (key: string) =>
      within(
        3_000,
        recordUsage(db, {
          ...usage(id, key, ""),
          reservationId: undefined,
          requestId: `${key}-${randomUUID()}`,
        }),
      );

    await db
      .transaction(async (tx) => {
        expect((await resetBreaker(tx, admin, own, row.id)).ok).toBe(true);
        expect((await store("reset")).ok).toBe(true);
        throw new Rollback();
      })
      .catch(rolledBack);
    await db
      .transaction(async (tx) => {
        const saved = await saveBreakerSettings(tx, admin, own, id, {
          breakerMode: "monitor",
          breakerWindowSeconds: 120,
          breakerMaxWindowSpendUsd: null,
          breakerMaxWindowRequests: null,
          breakerMaxStepUsd: "0.50",
          breakerCooldownSeconds: 900,
          breakerCustomerMaxWindowSpendUsd: null,
          breakerCustomerMaxWindowRequests: null,
          breakerProjectMaxWindowSpendUsd: null,
          breakerProjectMaxWindowRequests: null,
        });
        expect(saved.ok).toBe(true);
        expect((await store("save")).ok).toBe(true);
        throw new Rollback();
      })
      .catch(rolledBack);
  });

  it("saves its settings, audited, in the admin's organization only", async () => {
    const id = await project({ breakerMode: "off" });
    const values = {
      breakerMode: "monitor" as const,
      breakerWindowSeconds: 120,
      breakerMaxWindowSpendUsd: "2.50",
      breakerMaxWindowRequests: null,
      breakerMaxStepUsd: null,
      breakerCooldownSeconds: 900,
      breakerCustomerMaxWindowSpendUsd: null,
      breakerCustomerMaxWindowRequests: null,
      breakerProjectMaxWindowSpendUsd: null,
      breakerProjectMaxWindowRequests: null,
    };
    const elsewhere = { organizationId: randomUUID() };
    expect(
      await saveBreakerSettings(
        db,
        { ...admin, ...elsewhere },
        elsewhere,
        id,
        values,
      ),
    ).toEqual({ ok: false, error: "not_found" });
    const saved = await saveBreakerSettings(db, admin, own, id, values);
    expect(saved.ok && saved.project).toMatchObject(values);
    const entries = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.action, "project.updated"));
    const entry = entries.find(
      (e) =>
        (e.details as Record<string, { to?: unknown }>)?.breakerMode?.to ===
          "monitor" &&
        (e.details as Record<string, { to?: unknown }>)?.breakerWindowSeconds
          ?.to === 120,
    );
    expect(entry).toBeDefined();
    await db.delete(auditLog).where(eq(auditLog.id, entry!.id));
  });
});
