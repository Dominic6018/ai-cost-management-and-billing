import "dotenv/config";
import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import { forecastWithRange } from "@/lib/forecast";
import { budgetRunOut } from "@/lib/run-out";
import { COMMAND_LINE, type AuditActor } from "./audit";
import { createBillingCustomer } from "./billing";
import { changePlan, createBillingPlan } from "./billing-plans";
import { getCustomerForecastInputs } from "./customer-forecast";
import { auditLog, organizations, projects, usageEvents } from "./schema";

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 1,
  onnotice: () => {},
});
const db = drizzle(client);
const organizationIds: string[] = [];

afterAll(async () => {
  if (organizationIds.length > 0) {
    await db
      .delete(auditLog)
      .where(inArray(auditLog.organizationId, organizationIds));
    await db
      .delete(projects)
      .where(inArray(projects.organizationId, organizationIds));
    await db
      .delete(organizations)
      .where(inArray(organizations.id, organizationIds));
  }
  await client.end();
});

// Mid-December: the pace window is December 8 to 14.
const NOW = new Date("2026-12-15T12:00:00Z");

async function setup() {
  const [organization] = await db
    .insert(organizations)
    .values({ name: "Forecast test", slug: `it-${randomUUID()}` })
    .returning();
  organizationIds.push(organization.id);
  const scope = { organizationId: organization.id };
  const actor: AuditActor = {
    ...COMMAND_LINE,
    organizationId: organization.id,
  };
  const [project] = await db
    .insert(projects)
    .values({
      organizationId: organization.id,
      name: "Forecast",
      slug: `it-${randomUUID()}`,
    })
    .returning();
  const usage = (customerId: string | null, costUsd: string, at: string) =>
    db.insert(usageEvents).values({
      projectId: project.id,
      provider: "openai",
      model: "gpt-4.1",
      inputTokens: 1,
      outputTokens: 1,
      costUsd,
      customerId,
      occurredAt: new Date(at),
    });
  return { organization, scope, actor, usage };
}

describe("customer forecasts", () => {
  it("forecasts each customer and dates the day their usage limit runs out", async () => {
    const t = await setup();
    const created = await createBillingCustomer(db, t.actor, {
      ...t.scope,
      externalId: "cus_limited",
      name: "Limited",
    });
    const plan = await createBillingPlan(db, t.actor, {
      ...t.scope,
      slug: "capped",
      name: "Capped",
      monthlyFeeMicros: 0n,
      includedUsageMicros: 0n,
      usageMultiplier: "1",
      monthlyUsageLimitMicros: 100_000_000n,
    });
    if (!created.ok || !plan.ok) throw new Error("setup failed");
    await changePlan(
      db,
      t.actor,
      created.customer,
      plan.plan,
      "2026-12-01",
      new Date("2026-12-01T00:00:00Z"),
    );
    // $5 on each of December 1 to 14: $70 this month, $35 in the pace
    // window, so $5 a day; the $30 left of $100 lasts 6 days.
    for (let day = 1; day <= 14; day++) {
      await t.usage(
        "cus_limited",
        "5",
        `2026-12-${String(day).padStart(2, "0")}T10:00:00Z`,
      );
    }
    // A customer seen only since yesterday, one only in November, usage
    // with no customer, and another organization: no forecast for them.
    await t.usage("cus_new", "2", "2026-12-14T10:00:00Z");
    await t.usage("cus_gone", "9", "2026-10-01T10:00:00Z");
    await t.usage(null, "50", "2026-12-10T10:00:00Z");
    const other = await setup();
    await other.usage("cus_limited", "1000", "2026-12-10T10:00:00Z");

    const rows = await getCustomerForecastInputs(db, t.scope, NOW);
    expect(rows.map((r) => r.customerId)).toEqual(["cus_limited", "cus_new"]);
    const [limited, fresh] = rows;
    expect(limited).toMatchObject({
      month: "70.000000",
      last7FullDays: "35.000000",
      planSlug: "capped",
      limitUsd: "100.000000",
    });
    expect(limited.paceDaysUsd).toEqual(Array(7).fill("5.000000"));

    const inputs = (row: (typeof rows)[number]) => ({
      monthSpentUsd: row.month,
      paceUsd: row.last7FullDays,
      paceDaysUsd: row.paceDaysUsd,
      earliestUsageAt: row.earliestUsageAt,
    });
    // $70 + $5 a day for the 16.5 days left.
    expect(forecastWithRange(inputs(limited), NOW)).toMatchObject({
      enough: true,
      projectedUsd: "152.500000",
    });
    expect(
      budgetRunOut({ ...inputs(limited), budgetUsd: limited.limitUsd }, NOW),
    ).toEqual({
      state: "runs_out",
      at: new Date("2026-12-21T12:00:00Z"),
      day: "2026-12-21",
    });

    // One day of history isn't a pace.
    expect(fresh).toMatchObject({ planSlug: null, limitUsd: null });
    expect(forecastWithRange(inputs(fresh), NOW)).toMatchObject({
      enough: false,
      historyDays: 1,
    });
  });
});
