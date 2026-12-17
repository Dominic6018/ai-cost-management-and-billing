import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, describe, expect, it, vi } from "vitest";
import type { AlertConfig } from "@/lib/budget-notifications";
import type { SendEmail } from "@/lib/email";
import { parseEnv } from "@/lib/env";
import { COMMAND_LINE, type AuditActor } from "./audit";
import { createBillingCustomer } from "./billing";
import { changePlan, createBillingPlan } from "./billing-plans";
import { runCustomerLimitAlerts } from "./customer-limit-alerts";
import {
  alertRecipients,
  auditLog,
  customerLimitNotifications,
  organizations,
  projects,
  usageEvents,
  users,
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
    // Their alert recipients go with them.
    await db
      .delete(users)
      .where(inArray(users.organizationId, organizationIds));
    await db
      .delete(organizations)
      .where(inArray(organizations.id, organizationIds));
  }
  await client.end();
});

// The installation's webhook, and a mail server for organizations' own
// recipients. The tests' organization isn't the default one, so its
// alerts go to its recipients only.
const config: AlertConfig = {
  webhook: { url: "https://hooks.example.com/limits" },
  sender: { smtpUrl: "smtp://mail.example.com", from: "alerts@example.com" },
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
  const recipient = `limits-${randomUUID()}@example.com`;
  const [account] = await db
    .insert(users)
    .values({ ...scope, email: recipient, passwordHash: "unused" })
    .returning();
  await db.insert(alertRecipients).values({ ...scope, userId: account.id });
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
  return { customer: customer.customer, spend, recipient };
}

const okFetch = () => vi.fn<typeof fetch>(async () => new Response("ok"));
const okEmail = () => vi.fn<SendEmail>(async () => ({ rejected: [] }));

describe("customer usage-limit alerts", () => {
  it("warn at 80% once, then report the limit reached once", async () => {
    const t = await setup();
    const mine = (
      results: Awaited<ReturnType<typeof runCustomerLimitAlerts>>,
    ) =>
      results
        .filter((r) => r.alert.customer.id === t.customer.id)
        .map((r) => `${r.alert.thresholdPercent} ${r.channel} ${r.outcome}`);

    await t.spend("7.990000");
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          sendEmail: okEmail(),
        }),
      ),
    ).toEqual([]);

    await t.spend("0.510000"); // $8.50 of $10: 85%
    const warned = okEmail();
    const fetch = okFetch();
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          sendEmail: warned,
          fetch,
        }),
      ),
    ).toEqual(["80 team_email sent"]);
    const [to, email] = warned.mock.calls.find(([{ to }]) =>
      to.includes(t.recipient),
    )!;
    expect(to).toEqual({ ...config.sender, to: [t.recipient] });
    expect(email.subject).toBe(
      `Limited Co: 85.0% of their usage limit used for ${NOW.toISOString().slice(0, 7)}`,
    );
    // The installation's webhook doesn't get another organization's alert.
    expect(
      fetch.mock.calls.some(([, init]) =>
        String(init?.body).includes(t.customer.externalId),
      ),
    ).toBe(false);
    // Running again sends nothing new.
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          sendEmail: okEmail(),
        }),
      ),
    ).toEqual(["80 team_email already_sent"]);

    await t.spend("2.000000"); // $10.50: over the limit
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          sendEmail: okEmail(),
        }),
      ),
    ).toEqual(["100 team_email sent"]);
    expect(
      mine(
        await runCustomerLimitAlerts(db, {
          config,
          now: NOW,
          sendEmail: okEmail(),
        }),
      ),
    ).toEqual(["100 team_email already_sent"]);
  });

  it("retries a failed delivery on the next run", async () => {
    const t = await setup();
    await t.spend("9.000000");
    const down = vi.fn<SendEmail>(async () => {
      throw new Error("mail server down");
    });
    const first = await runCustomerLimitAlerts(db, {
      config,
      now: NOW,
      sendEmail: down,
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
      sendEmail: okEmail(),
    });
    expect(
      retry.find((r) => r.alert.customer.id === t.customer.id)?.outcome,
    ).toBe("sent");
  });

  it("sends another organization's alerts to its recipients only, never the installation's channels", async () => {
    const t = await setup();
    // Without recipients, the organization's alerts go nowhere.
    await db
      .delete(alertRecipients)
      .where(eq(alertRecipients.organizationId, t.customer.organizationId));
    await t.spend("9.000000");
    const fetch = okFetch();
    const results = await runCustomerLimitAlerts(db, {
      config: { webhook: config.webhook },
      now: NOW,
      fetch,
    });
    expect(
      results.filter((r) => r.alert.customer.id === t.customer.id),
    ).toEqual([]);
    expect(
      fetch.mock.calls.some(([, init]) =>
        String(init?.body).includes(t.customer.externalId),
      ),
    ).toBe(false);
  });

  it("sends nothing without a destination", async () => {
    expect(await runCustomerLimitAlerts(db, { config: {}, now: NOW })).toEqual(
      [],
    );
  });
});
