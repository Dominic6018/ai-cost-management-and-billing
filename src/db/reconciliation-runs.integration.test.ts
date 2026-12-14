import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import { reconcile, type BilledCost } from "@/lib/reconcile";
import { recordedDailyCost } from "./reconcile";
import {
  getReconciliation,
  listReconciliations,
  saveReconciliation,
} from "./reconciliation-runs";
import {
  projects,
  reconciliationLines,
  reconciliationRuns,
  usageEvents,
} from "./schema";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 4,
  onnotice: () => {},
});
const db = drizzle(client);

// A unique model and far-future days keep other tests' rows out.
const model = `it-recon-${randomUUID()}`;
const from = "2043-05-01";
const to = "2043-05-03";
// Long after the period: every day is final.
const later = new Date("2043-06-01T00:00:00Z");
let projectId: string;

const billed = (day1: bigint, day2: bigint): BilledCost[] => [
  { day: "2043-05-01", model, costType: "tokens", micros: day1 },
  { day: "2043-05-02", model, costType: "tokens", micros: day2 },
  { day: "2043-05-01", model: null, costType: "code_execution", micros: 1n },
];

async function report(bill: BilledCost[]) {
  const recorded = (
    await recordedDailyCost(db, {
      provider: "anthropic",
      from: new Date(`${from}T00:00:00Z`),
      to: new Date(`${to}T00:00:00Z`),
    })
  ).filter((cost) => cost.model === model);
  return reconcile(bill, recorded);
}

async function usageSnapshot() {
  return db
    .select({
      count: sql<number>`count(*)::int`,
      total: sql<string>`coalesce(sum(${usageEvents.costUsd}), 0)::text`,
    })
    .from(usageEvents)
    .where(eq(usageEvents.projectId, projectId));
}

const runsForPeriod = () =>
  db
    .select()
    .from(reconciliationRuns)
    .where(
      and(
        eq(reconciliationRuns.provider, "anthropic"),
        eq(reconciliationRuns.periodFrom, from),
        eq(reconciliationRuns.periodTo, to),
      ),
    );

beforeAll(async () => {
  // A run left by an earlier, interrupted test.
  await db
    .delete(reconciliationRuns)
    .where(
      and(
        eq(reconciliationRuns.provider, "anthropic"),
        eq(reconciliationRuns.periodFrom, from),
        eq(reconciliationRuns.periodTo, to),
      ),
    );
  const [project] = await db
    .insert(projects)
    .values({ name: "Reconciliation test", slug: `it-${randomUUID()}` })
    .returning();
  projectId = project.id;
  const event = (costUsd: string, occurredAt: string) => ({
    projectId,
    provider: "anthropic" as const,
    model,
    inputTokens: 1,
    outputTokens: 1,
    costUsd,
    occurredAt: new Date(occurredAt),
  });
  // $100 recorded on the first day, in three requests; $5 on the second.
  await db
    .insert(usageEvents)
    .values([
      event("33.333333", "2043-05-01T01:00:00Z"),
      event("33.333333", "2043-05-01T02:00:00Z"),
      event("33.333334", "2043-05-01T23:59:59Z"),
      event("5.000000", "2043-05-02T12:00:00Z"),
    ]);
});

afterAll(async () => {
  await db
    .delete(reconciliationRuns)
    .where(eq(reconciliationRuns.periodFrom, from));
  await db.delete(usageEvents).where(eq(usageEvents.projectId, projectId));
  await db.delete(projects).where(eq(projects.id, projectId));
  await client.end();
});

describe("saveReconciliation", () => {
  it("stores $100 recorded against $107 billed as a $7 difference", async () => {
    const saved = await saveReconciliation(
      db,
      {
        provider: "anthropic",
        from,
        to,
        tolerancePercent: 2,
        source: "file",
        report: await report(billed(107_000_000n, 5_000_000n)),
      },
      later,
    );
    expect(saved).toMatchObject({ status: "different", lines: 3 });

    const stored = await getReconciliation(db, saved.id);
    expect(stored?.run).toMatchObject({
      status: "different",
      billedUsd: "112.000000",
      recordedUsd: "105.000000",
      unsupportedUsd: "0.000001",
      tolerancePercent: "2.00",
      source: "file",
    });
    // Differences first, then by day.
    expect(
      stored?.lines.map((l) => [l.day, l.status, l.billedUsd, l.diffUsd]),
    ).toEqual([
      ["2043-05-01", "different", "107.000000", "-7.000000"],
      [null, "unsupported", "0.000001", "-0.000001"],
      ["2043-05-02", "matched", "5.000000", "0.000000"],
    ]);
  });

  it("replaces the earlier run for the same period, and never changes usage", async () => {
    const before = await usageSnapshot();
    const first = (await runsForPeriod())[0];

    // The provider corrected its bill: now it matches.
    const saved = await saveReconciliation(
      db,
      {
        provider: "anthropic",
        from,
        to,
        tolerancePercent: 2,
        source: "api",
        report: await report(billed(100_000_000n, 5_000_000n)),
      },
      new Date(later.getTime() + 60_000),
    );

    const runs = await runsForPeriod();
    expect(runs).toHaveLength(1);
    expect(saved.id).toBe(first.id);
    expect(runs[0]).toMatchObject({ status: "matched", source: "api" });
    expect(runs[0].ranAt.getTime()).toBeGreaterThan(first.ranAt.getTime());
    const lines = await db
      .select()
      .from(reconciliationLines)
      .where(eq(reconciliationLines.runId, saved.id));
    expect(lines).toHaveLength(3);
    expect(lines.filter((l) => l.status === "different")).toHaveLength(0);

    expect(await usageSnapshot()).toEqual(before);
  });

  it("keeps one run and one set of lines when the same period is saved concurrently", async () => {
    const input = {
      provider: "anthropic" as const,
      from,
      to,
      tolerancePercent: 2,
      source: "api" as const,
      report: await report(billed(107_000_000n, 5_000_000n)),
    };
    await Promise.all(
      Array.from({ length: 8 }, () => saveReconciliation(db, input, later)),
    );
    const runs = await runsForPeriod();
    expect(runs).toHaveLength(1);
    const lines = await db
      .select()
      .from(reconciliationLines)
      .where(eq(reconciliationLines.runId, runs[0].id));
    expect(lines).toHaveLength(3);
  });

  it("marks a gap on a day the provider is still reporting as pending", async () => {
    // The morning after the period's last day: 2043-05-02 isn't final.
    const saved = await saveReconciliation(
      db,
      {
        provider: "anthropic",
        from,
        to,
        tolerancePercent: 2,
        source: "api",
        report: await report(billed(100_000_000n, 1_000_000n)),
      },
      new Date("2043-05-03T09:00:00Z"),
    );
    expect(saved.status).toBe("pending");
    const stored = await getReconciliation(db, saved.id);
    expect(stored?.lines.find((l) => l.day === "2043-05-02")).toMatchObject({
      status: "pending",
      diffUsd: "4.000000",
    });
  });

  it("keeps other periods and providers apart, newest first", async () => {
    const other = await saveReconciliation(
      db,
      {
        provider: "openai",
        from,
        to,
        tolerancePercent: 5,
        source: "file",
        report: reconcile([], []),
      },
      new Date("2043-07-01T00:00:00Z"),
    );
    expect(other.status).toBe("matched");
    const listed = (await listReconciliations(db)).filter(
      (run) => run.periodFrom === from,
    );
    expect(listed.map((run) => run.provider)).toEqual(["openai", "anthropic"]);
    expect(
      await db
        .select()
        .from(reconciliationRuns)
        .where(inArray(reconciliationRuns.id, [other.id])),
    ).toHaveLength(1);
  });

  it("refuses a line whose difference doesn't add up", async () => {
    const [run] = await runsForPeriod();
    await expect(
      db.insert(reconciliationLines).values({
        runId: run.id,
        kind: "tokens",
        day: from,
        model,
        billedUsd: "1.000000",
        recordedUsd: "2.000000",
        diffUsd: "0.000000",
        status: "matched",
      }),
    ).rejects.toThrow();
  });
});
