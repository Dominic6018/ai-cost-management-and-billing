import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import type { ReserveRequest } from "@/lib/budget-reservations";
import type { UsageInput } from "@/lib/usage";
import { COMMAND_LINE } from "./audit";
import { getBudgetCheckInputs } from "./budget-check";
import { endReservation, reserveBudget } from "./budget-reservations";
import { getReservationHealth } from "./reservation-health";
import {
  budgetReservations,
  DEFAULT_ORGANIZATION_ID,
  modelPricing,
  projects,
} from "./schema";
import { repriceUnpriced } from "./unpriced";
import { recordUsage } from "./usage";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
// A pool, so concurrent reservations really run at the same time.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 10,
  onnotice: () => {},
});
const db = drizzle(client);

const model = `it-reserve-${randomUUID()}`;
let projectId: string;
let priceId: string;

beforeAll(async () => {
  const [project] = await db
    .insert(projects)
    .values({
      name: "Reservations test",
      slug: `it-${randomUUID()}`,
      monthlyBudgetUsd: "1.00",
      runBudgetUsd: "0.30",
    })
    .returning();
  projectId = project.id;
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
  // Deleting the project cascades to its reservations and usage.
  await db.delete(projects).where(eq(projects.id, projectId));
  await db.delete(modelPricing).where(eq(modelPricing.id, priceId));
  await client.end();
});

const request = (
  reservationId: string,
  usd: string,
  overrides: Partial<ReserveRequest> = {},
): ReserveRequest => ({
  reservationId,
  estimateMicros: BigInt(Math.round(Number(usd) * 1e6)),
  ttlSeconds: 600,
  ...overrides,
});

const usage = (overrides: Partial<UsageInput> = {}): UsageInput => ({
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
  ...overrides,
});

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

describe("reserveBudget", () => {
  it("never lets concurrent holds exceed the budget", async () => {
    // Twenty $0.10 holds at once against the $1.00 monthly budget.
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        reserveBudget(db, projectId, request(`burst-${i}`, "0.10")),
      ),
    );
    const allowed = results.filter((r) => r.ok && r.reservation);
    expect(allowed).toHaveLength(10);
    expect(
      results.filter((r) => r.ok && !r.reservation && !r.decision.allowed),
    ).toHaveLength(10);
    const inputs = await getBudgetCheckInputs(db, projectId, undefined);
    expect(inputs?.monthHeldUsd).toBe("1.000000");

    // Releasing them frees the budget again.
    for (let i = 0; i < 20; i++) {
      await endReservation(db, {
        projectId,
        reservationId: `burst-${i}`,
        status: "released",
      });
    }
    expect(
      (await getBudgetCheckInputs(db, projectId, undefined))?.monthHeldUsd,
    ).toBe("0.000000");
  });

  it("doesn't hold up usage for the project while it decides", async () => {
    // Storing usage checks its foreign key to the project with FOR KEY
    // SHARE, which a FOR UPDATE lock on the project's row would block.
    await db
      .transaction(async (tx) => {
        const held = await reserveBudget(
          tx,
          projectId,
          request("open", "0.01"),
        );
        expect(held.ok && held.reservation).toBeTruthy();
        const stored = await within(
          3_000,
          recordUsage(db, usage({ requestId: `lock-${randomUUID()}` })),
        );
        expect(stored.ok).toBe(true);
        throw new Rollback();
      })
      .catch(rolledBack);
  });

  it("still decides one reservation at a time", async () => {
    let second: Promise<unknown> | undefined;
    await db
      .transaction(async (tx) => {
        await reserveBudget(tx, projectId, request("first", "0.01"));
        second = reserveBudget(db, projectId, request("second", "0.01"));
        await expect(within(500, second)).rejects.toThrow("still waiting");
        throw new Rollback();
      })
      .catch(rolledBack);
    // Once the first is over, the second goes ahead.
    expect(await second).toMatchObject({ ok: true });
    await endReservation(db, {
      projectId,
      reservationId: "second",
      status: "released",
    });
  });

  it("checks the run budget, counting the run's holds", async () => {
    const first = await reserveBudget(
      db,
      projectId,
      request("run-a", "0.20", { runId: "run_x" }),
    );
    expect(first.ok && first.reservation?.status).toBe("held");
    const second = await reserveBudget(
      db,
      projectId,
      request("run-b", "0.20", { runId: "run_x" }),
    );
    expect(second.ok && second.decision.reasons).toEqual(["run_budget"]);
    // Another run isn't held back by run_x's hold.
    const other = await reserveBudget(
      db,
      projectId,
      request("run-c", "0.20", { runId: "run_y" }),
    );
    expect(other.ok && other.decision.allowed).toBe(true);
    for (const id of ["run-a", "run-c"]) {
      await endReservation(db, {
        projectId,
        reservationId: id,
        status: "released",
      });
    }
  });

  it("replays a reservation id, and refuses it for a different amount", async () => {
    const first = await reserveBudget(db, projectId, request("same", "0.05"));
    const again = await reserveBudget(db, projectId, request("same", "0.05"));
    expect(again.ok && again.replayed).toBe(true);
    expect(again.ok && again.reservation?.id).toBe(
      first.ok && first.reservation?.id,
    );
    expect(again.ok && again.decision.allowed).toBe(true);
    expect(await reserveBudget(db, projectId, request("same", "0.06"))).toEqual(
      {
        ok: false,
        error: "reservation_conflict",
      },
    );
    await endReservation(db, {
      projectId,
      reservationId: "same",
      status: "released",
    });
  });

  it("stops counting a hold once it expires", async () => {
    const at = new Date();
    await reserveBudget(
      db,
      projectId,
      request("short", "0.50", { ttlSeconds: 60 }),
      at,
    );
    const later = new Date(at.getTime() + 61_000);
    expect(
      (await getBudgetCheckInputs(db, projectId, undefined, at))?.monthHeldUsd,
    ).toBe("0.500000");
    expect(
      (await getBudgetCheckInputs(db, projectId, undefined, later))
        ?.monthHeldUsd,
    ).toBe("0.000000");
    // An expired hold can still be ended, so it isn't left unresolved,
    // and ending it changes no budget.
    const ended = await endReservation(db, {
      projectId,
      reservationId: "short",
      status: "released",
      now: later,
    });
    expect(ended?.status).toBe("released");
    expect(
      (await getBudgetCheckInputs(db, projectId, undefined, later))
        ?.monthHeldUsd,
    ).toBe("0.000000");
  });

  it("is settled by the usage recorded under it, once", async () => {
    await reserveBudget(db, projectId, request("step", "0.10"));
    const input = usage({
      reservationId: "step",
      requestId: `req-${randomUUID()}`,
    });
    const recorded = await recordUsage(db, input);
    expect(recorded.ok && recorded.event.costUsd).toBe("0.100000");
    const [row] = await db
      .select()
      .from(budgetReservations)
      .where(eq(budgetReservations.reservationKey, "step"));
    expect(row.status).toBe("settled");
    expect(row.endedAt).not.toBeNull();
    // A retry of the usage leaves it settled.
    await recordUsage(db, input);
    const [after] = await db
      .select()
      .from(budgetReservations)
      .where(eq(budgetReservations.reservationKey, "step"));
    expect(after.endedAt).toEqual(row.endedAt);
  });

  it("is undefined for an unknown project or reservation", async () => {
    expect(await reserveBudget(db, randomUUID(), request("x", "0.01"))).toEqual(
      { ok: false, error: "project_not_found" },
    );
    expect(
      await endReservation(db, {
        projectId,
        reservationId: "never-made",
        status: "released",
      }),
    ).toBeUndefined();
  });
});

describe("reservation lifecycle", () => {
  // Each test gets its own project, so spend from one can't affect another.
  const made: string[] = [];
  const project = async (monthlyBudgetUsd: string) => {
    const [row] = await db
      .insert(projects)
      .values({
        name: "Reservation lifecycle test",
        slug: `it-${randomUUID()}`,
        monthlyBudgetUsd,
      })
      .returning();
    made.push(row.id);
    return row.id;
  };
  const held = async (id: string, at?: Date) =>
    (await getBudgetCheckInputs(db, id, undefined, at))?.monthHeldUsd;
  const spent = async (id: string) =>
    (await getBudgetCheckInputs(db, id, undefined))?.monthSpentUsd;
  const reservation = async (id: string, key: string) =>
    (
      await db
        .select()
        .from(budgetReservations)
        .where(eq(budgetReservations.projectId, id))
    ).find((r) => r.reservationKey === key)!;

  afterAll(async () => {
    for (const id of made) {
      await db.delete(projects).where(eq(projects.id, id));
    }
  });

  it("grants exactly 5 of 100 concurrent $2 holds on a $10 budget", async () => {
    const id = await project("10.00");
    const results = await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        reserveBudget(db, id, request(`c-${i}`, "2.00")),
      ),
    );
    expect(results.filter((r) => r.ok && r.reservation)).toHaveLength(5);
    expect(results.filter((r) => r.ok && !r.decision.allowed)).toHaveLength(95);
    expect(await held(id)).toBe("10.000000");
  });

  it("keeps counting a hold settled by unpriced usage until it is priced", async () => {
    const id = await project("10.00");
    const unknown = `it-unknown-${randomUUID()}`;
    await reserveBudget(db, id, request("u", "9.00"));
    const recorded = await recordUsage(
      db,
      usage({ projectId: id, model: unknown, reservationId: "u" }),
    );
    expect(recorded.ok && recorded.event.pricingStatus).toBe("unpriced");
    const row = await reservation(id, "u");
    expect(row.status).toBe("awaiting_price");
    expect(row.usageEventId).toBe(recorded.ok && recorded.event.id);
    // The cost is unknown, so the $9 still counts and the budget is not free.
    expect(await held(id)).toBe("9.000000");
    const refused = await reserveBudget(db, id, request("next", "2.00"));
    expect(refused.ok && refused.decision.reasons).toEqual(["monthly_budget"]);
    // It can't be released to free the budget either...
    await endReservation(db, {
      projectId: id,
      reservationId: "u",
      status: "released",
    });
    expect((await reservation(id, "u")).status).toBe("awaiting_price");
    // ...nor does it lapse with time.
    expect(await held(id, new Date(Date.now() + 2 * 86_400_000))).toBe(
      "9.000000",
    );

    // Once priced, the usage counts instead of the hold.
    const [price] = await db
      .insert(modelPricing)
      .values({
        provider: "other",
        model: unknown,
        inputPerMTokUsd: "1",
        outputPerMTokUsd: "1",
        effectiveFrom: new Date("2026-01-01T00:00:00Z"),
      })
      .returning();
    try {
      await repriceUnpriced(db, COMMAND_LINE);
      expect((await reservation(id, "u")).status).toBe("settled");
      expect(await spent(id)).toBe("0.100000");
      expect(await held(id)).toBe("0.000000");
      const allowed = await reserveBudget(db, id, request("after", "2.00"));
      expect(allowed.ok && allowed.decision.allowed).toBe(true);
    } finally {
      await db.delete(modelPricing).where(eq(modelPricing.id, price.id));
    }
  });

  it("settles a hold whose usage arrives after it lapsed, counting it once", async () => {
    const id = await project("10.00");
    const at = new Date(Date.now() - 5 * 60_000);
    await reserveBudget(
      db,
      id,
      request("late", "0.50", { ttlSeconds: 60 }),
      at,
    );
    expect(await held(id)).toBe("0.000000");
    const input = usage({
      projectId: id,
      reservationId: "late",
      requestId: `req-${randomUUID()}`,
    });
    await recordUsage(db, input);
    const row = await reservation(id, "late");
    expect(row.status).toBe("settled");
    expect(row.endedAt! > row.expiresAt).toBe(true);
    expect(await spent(id)).toBe("0.100000");
    expect(await held(id)).toBe("0.000000");
    // Settling again, by a retry, changes nothing.
    await recordUsage(db, input);
    expect((await reservation(id, "late")).endedAt).toEqual(row.endedAt);
    expect(await spent(id)).toBe("0.100000");
  });

  it("reports lapsed holds, overruns, unpriced and late settlements", async () => {
    const id = await project("10.00");
    const at = new Date(Date.now() - 5 * 60_000);
    // Held $0.05; the usage cost $0.10.
    await reserveBudget(db, id, request("over", "0.05"));
    await recordUsage(db, usage({ projectId: id, reservationId: "over" }));
    // Lapsed and never resolved.
    await reserveBudget(
      db,
      id,
      request("gone", "0.25", { ttlSeconds: 60 }),
      at,
    );
    // Settled after it lapsed.
    await reserveBudget(
      db,
      id,
      request("slow", "0.20", { ttlSeconds: 60 }),
      at,
    );
    await recordUsage(db, usage({ projectId: id, reservationId: "slow" }));
    // Settled by unpriced usage.
    await reserveBudget(db, id, request("unk", "0.30"));
    await recordUsage(
      db,
      usage({
        projectId: id,
        model: `it-unknown-${randomUUID()}`,
        reservationId: "unk",
      }),
    );
    // Released in time: not a problem.
    await reserveBudget(db, id, request("fine", "0.40"));
    await endReservation(db, {
      projectId: id,
      reservationId: "fine",
      status: "released",
    });

    const rows = await getReservationHealth(
      db,
      { organizationId: DEFAULT_ORGANIZATION_ID },
      new Date(Date.now() - 86_400_000),
    );
    expect(rows.find((r) => r.projectId === id)).toEqual({
      projectId: id,
      projectName: "Reservation lifecycle test",
      holds: 5,
      lapsed: 1,
      lapsedUsd: "0.250000",
      awaitingPrice: 1,
      awaitingPriceUsd: "0.300000",
      overruns: 1,
      overrunUsd: "0.050000",
      endedLate: 1,
    });
    // Another organization sees none of it.
    const other = await getReservationHealth(
      db,
      { organizationId: randomUUID() },
      new Date(Date.now() - 86_400_000),
    );
    expect(other).toEqual([]);
  });
});
