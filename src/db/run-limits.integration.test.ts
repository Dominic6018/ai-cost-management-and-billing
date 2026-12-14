import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ReserveRequest } from "@/lib/budget-reservations";
import { parseEnv } from "@/lib/env";
import type { UsageInput } from "@/lib/usage";
import { getBudgetCheckInputs } from "./budget-check";
import {
  endReservation,
  ENFORCEMENT_ACTOR,
  reserveBudget,
} from "./budget-reservations";
import { listRunStops, resumeRun } from "./run-stops";
import {
  auditLog,
  DEFAULT_ORGANIZATION_ID,
  modelPricing,
  projects,
  runStops,
} from "./schema";
import { recordUsage } from "./usage";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
const url = parseEnv().DATABASE_URL;
const client = postgres(url, { max: 10, onnotice: () => {} });
const db = drizzle(client);

const model = `it-run-limits-${randomUUID()}`;
const admin = {
  userId: null,
  label: "admin@example.com",
  organizationId: DEFAULT_ORGANIZATION_ID,
};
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
  for (const id of made) {
    await db.delete(auditLog).where(eq(auditLog.target, `run-${id}`));
    await db.delete(projects).where(eq(projects.id, id));
  }
  await db.delete(modelPricing).where(eq(modelPricing.id, priceId));
  await client.end();
});

async function project(
  limits: Partial<typeof projects.$inferInsert> = {},
): Promise<string> {
  const [row] = await db
    .insert(projects)
    .values({
      name: "Run limits test",
      slug: `it-${randomUUID()}`,
      monthlyBudgetUsd: "100.00",
      ...limits,
    })
    .returning();
  made.push(row.id);
  return row.id;
}

const step = (
  key: string,
  runId: string,
  usd = "0.02",
  overrides: Partial<ReserveRequest> = {},
): ReserveRequest => ({
  reservationId: key,
  estimateMicros: BigInt(Math.round(Number(usd) * 1e6)),
  runId,
  ttlSeconds: 600,
  ...overrides,
});

/** $0.01 of usage: 10,000 input tokens at $1 per million. */
const usage = (projectId: string, runId: string, reservationId: string) =>
  ({
    projectId,
    provider: "other",
    model,
    inputTokens: 10_000,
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

const stopsFor = (projectId: string, runId: string) =>
  db
    .select()
    .from(runStops)
    .where(and(eq(runStops.projectId, projectId), eq(runStops.runId, runId)));

describe("run limits", () => {
  it("stops an agent retrying a failing tool at its step limit, for good", async () => {
    const id = await project({ runMaxSteps: 5, runBudgetUsd: "10.00" });
    const run = `run-${id}`;
    // Each attempt reserves, calls the model (which costs), and the tool
    // it then calls fails, so the agent tries again.
    const answers = [];
    for (let attempt = 1; attempt <= 8; attempt++) {
      const reserved = await reserveBudget(db, id, step(`a${attempt}`, run));
      answers.push(reserved);
      if (reserved.ok && reserved.reservation) {
        await recordUsage(db, usage(id, run, `a${attempt}`));
      }
    }
    const allowed = answers.map((a) => a.ok && a.decision.allowed);
    expect(allowed).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    // The sixth is refused for its steps, and stops the run.
    expect(answers[5].ok && answers[5].decision.reasons).toEqual(["run_steps"]);
    expect(answers[5].ok && answers[5].decision.run?.stopped?.reason).toBe(
      "run_steps",
    );
    // After that, the stop itself refuses it.
    expect(answers[6].ok && answers[6].decision.reasons).toContain(
      "run_stopped",
    );

    // The usage it already incurred is kept.
    const inputs = await getBudgetCheckInputs(db, id, run);
    expect(inputs?.runSpentUsd).toBe("0.050000");

    // One stop, with its reason and evidence, and one audit entry.
    const stops = await stopsFor(id, run);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toMatchObject({
      reason: "run_steps",
      resumedAt: null,
      details: { steps: 5, maxSteps: 5, spentUsd: "0.050000" },
    });
    const entries = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.target, run), eq(auditLog.action, "run.stopped")));
    expect(entries).toHaveLength(1);
    expect(entries[0].actorLabel).toBe(ENFORCEMENT_ACTOR);

    // Another run in the same project carries on.
    const other = await reserveBudget(db, id, step("other", `${run}-b`));
    expect(other.ok && other.decision.allowed).toBe(true);

    // A new process (a new connection pool, as after a restart) still
    // refuses the run.
    const fresh = postgres(url, { max: 1, onnotice: () => {} });
    try {
      const again = await reserveBudget(drizzle(fresh), id, step("a9", run));
      expect(again.ok && again.decision.reasons).toContain("run_stopped");
    } finally {
      await fresh.end();
    }
  });

  it("decides concurrent steps one at a time, stopping the run once", async () => {
    const id = await project({ runMaxSteps: 5 });
    const run = `run-${id}`;
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        reserveBudget(db, id, step(`c${i}`, run)),
      ),
    );
    expect(results.filter((r) => r.ok && r.reservation)).toHaveLength(5);
    expect(await stopsFor(id, run)).toHaveLength(1);
  });

  it("stops a run past its time limit, counted from its first step", async () => {
    const id = await project({ runMaxSeconds: 60 });
    const run = `run-${id}`;
    const start = new Date(Date.now() - 10 * 60_000);
    await reserveBudget(db, id, step("t1", run), start);
    const inTime = await reserveBudget(
      db,
      id,
      step("t2", run),
      new Date(start.getTime() + 59_000),
    );
    expect(inTime.ok && inTime.decision.allowed).toBe(true);
    const late = await reserveBudget(
      db,
      id,
      step("t3", run),
      new Date(start.getTime() + 61_000),
    );
    expect(late.ok && late.decision.reasons).toEqual(["run_duration"]);
    expect((await stopsFor(id, run))[0].reason).toBe("run_duration");
  });

  it("stops a run for money only once recorded spend uses its budget up", async () => {
    const id = await project({ runBudgetUsd: "0.02" });
    const run = `run-${id}`;
    // Too large for what's left, but something smaller still fits.
    const big = await reserveBudget(db, id, step("m1", run, "0.10"));
    expect(big.ok && big.decision.reasons).toEqual(["run_budget"]);
    expect(await stopsFor(id, run)).toHaveLength(0);
    // Held up to the cap, but holds can be released: refused, not stopped.
    await reserveBudget(db, id, step("m2", run, "0.02"));
    const held = await reserveBudget(db, id, step("m3", run, "0.01"));
    expect(held.ok && held.decision.reasons).toEqual(["run_budget"]);
    expect(await stopsFor(id, run)).toHaveLength(0);
    await endReservation(db, {
      projectId: id,
      reservationId: "m2",
      status: "released",
    });
    // Spent up to the cap: stopped.
    for (const key of ["m4", "m5"]) {
      await reserveBudget(db, id, step(key, run, "0.01"));
      await recordUsage(db, usage(id, run, key));
    }
    const none = await reserveBudget(db, id, step("m6", run, "0.01"));
    expect(none.ok && none.decision.reasons).toEqual(["run_budget"]);
    expect((await stopsFor(id, run))[0].reason).toBe("run_budget");
  });

  it("lets an admin resume a run in their organization only", async () => {
    const id = await project({ runMaxSteps: 1 });
    const run = `run-${id}`;
    await reserveBudget(db, id, step("r1", run));
    await reserveBudget(db, id, step("r2", run));
    const [stop] = await stopsFor(id, run);

    const listed = await listRunStops(db, {
      organizationId: DEFAULT_ORGANIZATION_ID,
    });
    expect(listed.find((s) => s.id === stop.id)?.projectName).toBe(
      "Run limits test",
    );
    // Another organization neither sees nor resumes it.
    const elsewhere = { organizationId: randomUUID() };
    expect(
      (await listRunStops(db, elsewhere)).find((s) => s.id === stop.id),
    ).toBeUndefined();
    expect(
      await resumeRun(
        db,
        { ...admin, organizationId: elsewhere.organizationId },
        elsewhere,
        stop.id,
      ),
    ).toEqual({ ok: false, error: "not_found" });

    const resumed = await resumeRun(
      db,
      admin,
      { organizationId: DEFAULT_ORGANIZATION_ID },
      stop.id,
    );
    expect(resumed.ok && resumed.stop.resumedBy).toBe(admin.label);
    // Twice is a no-op.
    expect(
      await resumeRun(
        db,
        admin,
        { organizationId: DEFAULT_ORGANIZATION_ID },
        stop.id,
      ),
    ).toEqual({ ok: false, error: "not_found" });

    // Its step count restarts: one more step, then it's stopped again.
    const next = await reserveBudget(db, id, step("r3", run));
    expect(next.ok && next.decision.allowed).toBe(true);
    const over = await reserveBudget(db, id, step("r4", run));
    expect(over.ok && over.decision.reasons).toEqual(["run_steps"]);
    expect(await stopsFor(id, run)).toHaveLength(2);
    const entries = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.target, run), eq(auditLog.action, "run.resumed")));
    expect(entries).toHaveLength(1);
  });

  it("is refused by the budget check too, without stopping anything", async () => {
    const id = await project({ runMaxSteps: 1 });
    const run = `run-${id}`;
    await reserveBudget(db, id, step("k1", run));
    const inputs = await getBudgetCheckInputs(db, id, run);
    expect(inputs?.runLimits).toMatchObject({ steps: 1, maxSteps: 1 });
    expect(await stopsFor(id, run)).toHaveLength(0);
  });
});
