import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { AlertConfig } from "@/lib/budget-notifications";
import { parseEnv } from "@/lib/env";
import { COMMAND_LINE, type AuditActor } from "./audit";
import { createBillingCustomer } from "./billing";
import { changePlan, createBillingPlan } from "./billing-plans";
import { runCustomerLimitAlerts } from "./customer-limit-alerts";
import {
  auditLog,
  customerLimitNotifications,
  organizations,
  projects,
  usageEvents,
} from "./schema";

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
    // Projects (and their usage) first: they don't cascade from organizations.
    await db
      .delete(projects)
      .where(inArray(projects.organizationId, organizationIds));
    await db
      .delete(organizations)
      .where(inArray(organizations.id, organizationIds));
  }
  await client.end();
});

const config: AlertConfig = {
  webhook: { url: "https://hooks.example.com/limits" },
};
const NOW = new Date();

/** A customer on a plan with a $10 monthly usage limit, from this month. */
async function setup() {
  const [organization] = await db
    .insert(organizations)
    .values({ name: "Limits test", slug: `it-${randomUUID()}` })
    .returning();
  organizationIds.push(organization.id);
  const scope = { organizationId: organization.id };
  const actor: AuditActor = {
    ...COMMAND_LINE,
    organizationId: organization.id,
  };
  const [project] = await db
    .insert(projects)
    .values({ ...scope, name: "App", slug: `it-${randomUUID()}` })
    .returning();
  const externalId = `cus-${randomUUID()}`;
  const customer = await createBillingCustomer(db, actor, {
    ...scope,
    externalId,
    name: "Limited Co",
  });
  const plan = await createBillingPlan(db, actor, {
    ...scope,
    slug: "capped",
    name: "Capped",
    monthlyFeeMicros: 20_000_000n,
    includedUsageMicros: 0n,
    usageMultiplier: "1.0000",
    monthlyUsageLimitMicros: 10_000_000n,
  });
  if (!customer.ok || !plan.ok) throw new Error("setup failed");
  const month = `${NOW.toISOString().slice(0, 7)}-01`;
  await changePlan(db, actor, customer.customer, plan.plan, month, NOW);
  const spend = (costUsd: string) =>
    db.insert(usageEvents).values({
      projectId: project.id,
      provider: "openai",
      model: "gpt-4.1",
      inputTokens: 1000,
      outputTokens: 100,
      costUsd,
      pricingStatus: "priced",
      occurredAt: NOW,
      customerId: externalId,
    });
  return { customer: customer.customer, spend };
}

const okFetch = () => vi.fn<typeof fetch>(async () => new Response("ok"));

describe("customer usage-limit alerts", () => {
  it("warn at 80% once, then report the limit reached once", async () => {
    const t = await setup();
    const mine = (
      results: Awaited<ReturnType<typeof runCustomerLimitAlerts>>,
    ) =>
      results
        .filter((r) => r.alert.customer.id === t.customer.id)
        .map((r) => `${r.alert.thresholdPercent} ${r.outcome}`);

    await t.spend("7.990000");
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          fetch: okFetch(),
        }),
      ),
    ).toEqual([]);

    await t.spend("0.510000"); // $8.50 of $10: 85%
    const warned = okFetch();
    expect(
      mine(
        await runCustomerLimitAlerts(db, { config, now: NOW, fetch: warned }),
      ),
    ).toEqual(["80 sent"]);
    const body = JSON.parse(
      String(
        warned.mock.calls.find(([, init]) =>
          String(init?.body).includes(t.customer.externalId),
        )?.[1]?.body,
      ),
    );
    expect(body).toMatchObject({
      type: "customer.limit_threshold_reached",
      customer: { externalId: t.customer.externalId, name: "Limited Co" },
      plan: { slug: "capped", name: "Capped" },
      thresholdPercent: 80,
      status: "warning",
      spentUsd: "8.500000",
      limitUsd: "10.000000",
      usedPercent: "85.0%",
    });
    // Running again sends nothing new.
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          fetch: okFetch(),
        }),
      ),
    ).toEqual(["80 already_sent"]);

    await t.spend("2.000000"); // $10.50: over the limit
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          fetch: okFetch(),
        }),
      ),
    ).toEqual(["100 sent"]);
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          fetch: okFetch(),
        }),
      ),
    ).toEqual(["100 already_sent"]);
  });

  it("retries a failed delivery on the next run", async () => {
    const t = await setup();
    await t.spend("9.000000");
    const down = vi.fn<typeof fetch>(
      async () => new Response("down", { status: 503 }),
    );
    const first = await runCustomerLimitAlerts(db, {
      config,
      now: NOW,
      fetch: down,
    });
    expect(
      first.find((r) => r.alert.customer.id === t.customer.id)?.outcome,
    ).toBe("failed");
    const claims = await db
      .select()
      .from(customerLimitNotifications)
      .where(eq(customerLimitNotifications.customerId, t.customer.id));
    expect(claims).toEqual([]);
    const retry = await runCustomerLimitAlerts(db, {
      config,
      now: NOW,
      fetch: okFetch(),
    });
    expect(
      retry.find((r) => r.alert.customer.id === t.customer.id)?.outcome,
    ).toBe("sent");
  });

  it("sends nothing without a destination", async () => {
    expect(await runCustomerLimitAlerts(db, { config: {}, now: NOW })).toEqual(
      [],
    );
  });
});
