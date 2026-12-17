import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, count, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import type { UsageInput } from "@/lib/usage";
import { getBudgetCheckInputs } from "./budget-check";
import {
  modelPricing,
  projects,
  usageEvents,
  usageSpendRollups,
} from "./schema";
import { recordUsage } from "./usage";
import { rollupDifferences } from "./usage-rollups";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 1,
  onnotice: () => {},
});
const db = drizzle(client);
// A pool, for writes that race each other.
const poolClient = postgres(parseEnv().DATABASE_URL, {
  max: 10,
  onnotice: () => {},
});
const pool = drizzle(poolClient);

const run = randomUUID();
const model = `it-rollup-${run}`;
// A month years ahead that only this test uses.
const now = new Date("2034-03-20T12:00:00Z");
const projectIds: string[] = [];
let pricingId: string;

async function newProject(): Promise<string> {
  const [project] = await db
    .insert(projects)
    .values({ name: "Rollup test", slug: `it-${randomUUID()}` })
    .returning({ id: projects.id });
  projectIds.push(project.id);
  return project.id;
}

function usage(projectId: string, overrides: Partial<UsageInput> = {}) {
  return {
    projectId,
    provider: "anthropic",
    model,
    // 1,000 input tokens at $3/MTok: $0.003000 each.
    inputTokens: 1_000,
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
    occurredAt: new Date("2034-03-05T10:00:00Z"),
    ...overrides,
  } satisfies UsageInput;
}

async function rollup(projectId: string, month: string, customerId = "") {
  const [row] = await db
    .select({
      costUsd: usageSpendRollups.costUsd,
      events: usageSpendRollups.events,
    })
    .from(usageSpendRollups)
    .where(
      and(
        eq(usageSpendRollups.projectId, projectId),
        eq(usageSpendRollups.month, month),
        eq(usageSpendRollups.customerId, customerId),
      ),
    );
  return row;
}

beforeAll(async () => {
  const [price] = await db
    .insert(modelPricing)
    .values({
      provider: "anthropic",
      model,
      inputPerMTokUsd: "3",
      outputPerMTokUsd: "15",
      effectiveFrom: new Date("2030-01-01T00:00:00Z"),
    })
    .returning({ id: modelPricing.id });
  pricingId = price.id;
});

afterAll(async () => {
  // Deleting the projects cascades to their usage and rollups.
  await db.delete(projects).where(inArray(projects.id, projectIds));
  await db.delete(modelPricing).where(eq(modelPricing.id, pricingId));
  await client.end();
  await poolClient.end();
});

describe("usage_spend_rollups", () => {
  it("adds each new event once, by month and customer", async () => {
    const projectId = await newProject();
    const requestId = `req_${randomUUID()}`;
    for (let i = 0; i < 2; i++) {
      // The second is a replay of the first, and adds nothing.
      const result = await recordUsage(
        db,
        usage(projectId, { requestId, customerId: `cus_a_${run}` }),
      );
      expect(result.ok).toBe(true);
    }
    await recordUsage(db, usage(projectId));
    // Usage reported late lands in its own month.
    await recordUsage(
      db,
      usage(projectId, { occurredAt: new Date("2034-02-28T23:59:59Z") }),
    );

    expect(await rollup(projectId, "2034-03-01", `cus_a_${run}`)).toEqual({
      costUsd: "0.003000",
      events: 1,
    });
    expect(await rollup(projectId, "2034-03-01")).toEqual({
      costUsd: "0.003000",
      events: 1,
    });
    expect(await rollup(projectId, "2034-02-01")).toEqual({
      costUsd: "0.003000",
      events: 1,
    });
    expect(await rollupDifferences(db, { projectId })).toEqual([]);
  });

  it("follows a price set later, a moved event and a deleted one", async () => {
    const projectId = await newProject();
    const [unpriced] = await db
      .insert(usageEvents)
      .values({
        projectId,
        provider: "anthropic",
        model,
        occurredAt: new Date("2034-03-02T00:00:00Z"),
        pricingStatus: "unpriced",
        unpricedReason: "no_pricing",
      })
      .returning({ id: usageEvents.id });
    expect(await rollup(projectId, "2034-03-01")).toEqual({
      costUsd: "0.000000",
      events: 1,
    });

    // Priced later, the way repricing does.
    await db
      .update(usageEvents)
      .set({
        costUsd: "1.234567",
        pricingStatus: "priced",
        unpricedReason: null,
      })
      .where(eq(usageEvents.id, unpriced.id));
    expect(await rollup(projectId, "2034-03-01")).toEqual({
      costUsd: "1.234567",
      events: 1,
    });

    // Moved to a customer: out of one rollup and into another.
    await db
      .update(usageEvents)
      .set({ customerId: `cus_b_${run}` })
      .where(eq(usageEvents.id, unpriced.id));
    expect(await rollup(projectId, "2034-03-01")).toEqual({
      costUsd: "0.000000",
      events: 0,
    });
    expect(await rollup(projectId, "2034-03-01", `cus_b_${run}`)).toEqual({
      costUsd: "1.234567",
      events: 1,
    });

    await db.delete(usageEvents).where(eq(usageEvents.id, unpriced.id));
    expect(await rollup(projectId, "2034-03-01", `cus_b_${run}`)).toEqual({
      costUsd: "0.000000",
      events: 0,
    });
    expect(await rollupDifferences(db, { projectId })).toEqual([]);
  });

  it("stays exact when usage arrives concurrently", async () => {
    const projectId = await newProject();
    const results = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        recordUsage(
          pool,
          usage(projectId, {
            customerId: i % 2 ? `cus_odd_${run}` : undefined,
          }),
        ),
      ),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await rollup(projectId, "2034-03-01")).toEqual({
      costUsd: "0.060000",
      events: 20,
    });
    expect(await rollup(projectId, "2034-03-01", `cus_odd_${run}`)).toEqual({
      costUsd: "0.060000",
      events: 20,
    });
    expect(await rollupDifferences(db, { projectId })).toEqual([]);
  });

  it("goes with its project", async () => {
    const projectId = await newProject();
    await recordUsage(db, usage(projectId, { customerId: `cus_c_${run}` }));
    await db.delete(projects).where(eq(projects.id, projectId));
    const left = await db
      .select()
      .from(usageSpendRollups)
      .where(eq(usageSpendRollups.projectId, projectId));
    expect(left).toEqual([]);
  });
});

describe("truncating usage_events", () => {
  it("empties the rollups too", async () => {
    const projectId = await newProject();
    await recordUsage(db, usage(projectId));
    const rollback = new Error("rollback");
    // In a transaction that's rolled back, so no other usage is lost.
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`truncate usage_events cascade`);
        const [left] = await tx.select({ n: count() }).from(usageSpendRollups);
        expect(left.n).toBe(0);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await rollupDifferences(db, { projectId })).toEqual([]);
  });
});

describe("budget check from the rollups", () => {
  it("matches the month's usage to the micro-dollar", async () => {
    const projectId = await newProject();
    await db.insert(usageEvents).values(
      [
        ["2034-03-01T00:00:00Z", "0.000001", `cus_d_${run}`],
        ["2034-03-19T23:00:00Z", "2.500000", null],
        ["2034-03-10T00:00:00Z", "0.333333", `cus_d_${run}`],
        // Last month: not this month's spend.
        ["2034-02-28T23:59:59Z", "9.000000", `cus_d_${run}`],
      ].map(([occurredAt, costUsd, customerId]) => ({
        projectId,
        provider: "anthropic" as const,
        model,
        occurredAt: new Date(occurredAt!),
        costUsd,
        customerId,
      })),
    );
    const inputs = await getBudgetCheckInputs(
      db,
      projectId,
      undefined,
      now,
      `cus_d_${run}`,
    );
    expect(inputs?.monthSpentUsd).toBe("2.833334");
    expect(inputs?.customer?.spentUsd).toBe("0.333334");
  });

  it("reads the rollup rather than summing every event", async () => {
    const projectId = await newProject();
    await recordUsage(db, usage(projectId, { customerId: `cus_e_${run}` }));
    // Only the rollup changes, so only a check that reads it sees this.
    await db
      .update(usageSpendRollups)
      .set({ costUsd: "7.000000" })
      .where(eq(usageSpendRollups.projectId, projectId));
    const inputs = await getBudgetCheckInputs(
      db,
      projectId,
      undefined,
      now,
      `cus_e_${run}`,
    );
    expect(inputs?.monthSpentUsd).toBe("7.000000");
    expect(inputs?.customer?.spentUsd).toBe("7.000000");
  });
});
