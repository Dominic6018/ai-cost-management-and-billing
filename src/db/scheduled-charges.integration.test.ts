import "dotenv/config";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";
import { COMMAND_LINE, type AuditActor } from "./audit";
import { createBillingCustomer } from "./billing";
import { changePlan, createBillingPlan } from "./billing-plans";
import { runMonthlyCharges, SCHEDULED_JOB_LABEL } from "./scheduled-charges";
import { auditLog, billingLedgerEntries, organizations } from "./schema";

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
      .delete(organizations)
      .where(inArray(organizations.id, organizationIds));
  }
  await client.end();
});

// October is charged in December; the plan starts in September.
const SEPTEMBER = new Date("2026-09-15T12:00:00Z");
const NOVEMBER = new Date("2026-11-02T03:00:00Z");

describe("the scheduled monthly charges", () => {
  it("charges last month once, in every organization, as a scheduled job", async () => {
    const [organization] = await db
      .insert(organizations)
      .values({ name: "Scheduled test", slug: `it-${randomUUID()}` })
      .returning();
    organizationIds.push(organization.id);
    const actor: AuditActor = {
      ...COMMAND_LINE,
      organizationId: organization.id,
    };
    const scope = { organizationId: organization.id };
    const created = await createBillingCustomer(db, actor, {
      ...scope,
      externalId: "cus_scheduled",
      name: "Scheduled Co",
    });
    const plan = await createBillingPlan(db, actor, {
      ...scope,
      slug: "basic",
      name: "Basic",
      monthlyFeeMicros: 19_000_000n,
      includedUsageMicros: 0n,
      usageMultiplier: "1.0000",
    });
    if (!created.ok || !plan.ok) throw new Error("setup failed");
    const subscribed = await changePlan(
      db,
      actor,
      created.customer,
      plan.plan,
      "2026-09-01",
      SEPTEMBER,
    );
    expect(subscribed.ok).toBe(true);

    const entries = () =>
      db
        .select({
          kind: billingLedgerEntries.kind,
          amountUsd: billingLedgerEntries.amountUsd,
          period: billingLedgerEntries.period,
          createdBy: billingLedgerEntries.createdBy,
        })
        .from(billingLedgerEntries)
        .where(eq(billingLedgerEntries.customerId, created.customer.id));

    const first = await runMonthlyCharges(db, NOVEMBER);
    expect(first.month).toBe("2026-10-01");
    expect(first.charged).toBeGreaterThanOrEqual(1);
    expect(await entries()).toEqual([
      {
        kind: "plan_fee",
        amountUsd: "19.000000",
        period: "2026-10-01",
        createdBy: SCHEDULED_JOB_LABEL,
      },
    ]);

    // The next day's run posts nothing new for them.
    const second = await runMonthlyCharges(
      db,
      new Date("2026-11-03T03:00:00Z"),
    );
    expect(second.alreadyCharged).toBeGreaterThanOrEqual(1);
    expect(await entries()).toHaveLength(1);

    const [audited] = await db
      .select({ actorLabel: auditLog.actorLabel })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.organizationId, organization.id),
          eq(auditLog.action, "billing.charged"),
        ),
      );
    expect(audited.actorLabel).toBe(SCHEDULED_JOB_LABEL);
  });
});
