import { and, eq, gt, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { alertPeriod } from "@/lib/budget-notifications";
import { alertRouting } from "./alert-routing";
import {
  deliverCustomerLimitAlert,
  planCustomerLimitAlerts,
  type CustomerLimitAlert,
  type CustomerLimitUsage,
} from "@/lib/customer-limit-alerts";
import type { AlertChannel } from "./schema";
import {
  billingCustomers,
  billingPlans,
  billingSubscriptions,
  customerLimitNotifications,
  projects,
  usageEvents,
} from "./schema";
import type {
  AlertOutcome,
  RunBudgetAlertsOptions,
} from "./budget-notifications";

type Database = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "delete"
>;

/**
 * Every customer on a plan with a monthly usage limit this UTC month, in
 * every organization, with their AI cost so far this month across their
 * organization's projects. Unpriced usage has no cost yet, so it doesn't
 * count, as in budget checks.
 */
export async function customerLimitUsage(
  db: Pick<Database, "select">,
  now: Date,
): Promise<CustomerLimitUsage[]> {
  const month = `${alertPeriod(now)}-01`;
  const monthStart = `${month}T00:00:00Z`;
  const spent = sql<string>`coalesce((
    select sum(${usageEvents.costUsd})
    from ${usageEvents}
    inner join ${projects} on ${projects.id} = ${usageEvents.projectId}
    where ${projects.organizationId} = ${billingCustomers.organizationId}
      and ${usageEvents.customerId} = ${billingCustomers.externalId}
      and ${usageEvents.occurredAt} >= ${monthStart}::timestamptz
  ), 0)::numeric(14, 6)::text`;
  const rows = await db
    .select({
      id: billingCustomers.id,
      externalId: billingCustomers.externalId,
      name: billingCustomers.name,
      organizationId: billingCustomers.organizationId,
      planSlug: billingPlans.slug,
      planName: billingPlans.name,
      limitUsd: billingPlans.monthlyUsageLimitUsd,
      spentUsd: spent,
    })
    .from(billingCustomers)
    .innerJoin(
      billingSubscriptions,
      eq(billingSubscriptions.customerId, billingCustomers.id),
    )
    .innerJoin(billingPlans, eq(billingPlans.id, billingSubscriptions.planId))
    .where(
      and(
        isNotNull(billingPlans.monthlyUsageLimitUsd),
        lte(billingSubscriptions.startsOn, month),
        or(
          isNull(billingSubscriptions.endsOn),
          gt(billingSubscriptions.endsOn, month),
        ),
      ),
    );
  return rows.map((row) => ({
    customer: {
      id: row.id,
      externalId: row.externalId,
      name: row.name,
      organizationId: row.organizationId,
    },
    plan: { slug: row.planSlug, name: row.planName },
    limitUsd: row.limitUsd as string,
    spentUsd: row.spentUsd,
  }));
}

export interface CustomerLimitResult {
  alert: CustomerLimitAlert;
  channel: AlertChannel;
  outcome: AlertOutcome;
  error?: string;
}

/**
 * Tells the customer's organization, on each of its channels (see
 * alertRouting), when a customer reaches
 * 80% of their plan's monthly usage limit and when they reach it: once per
 * customer, month, threshold and channel. Claimed before sending, so
 * overlapping runs don't both send, and released if delivery fails, so
 * the next run retries, as for budget alerts.
 */
export async function runCustomerLimitAlerts(
  db: Database,
  options: RunBudgetAlertsOptions,
): Promise<CustomerLimitResult[]> {
  const now = options.now ?? new Date();
  const routing = await alertRouting(db, options.config);
  if (!routing.any) return [];
  const alerts = planCustomerLimitAlerts(
    await customerLimitUsage(db, now),
    now,
  );
  if (alerts.length === 0) return [];

  const sent = await db
    .select({
      customerId: customerLimitNotifications.customerId,
      thresholdPercent: customerLimitNotifications.thresholdPercent,
      channel: customerLimitNotifications.channel,
    })
    .from(customerLimitNotifications)
    .where(eq(customerLimitNotifications.period, alertPeriod(now)));
  // Once "limit reached" was sent, an 80% message would be news to no one.
  const alreadySent = (alert: CustomerLimitAlert, channel: AlertChannel) =>
    sent.some(
      (row) =>
        row.customerId === alert.customer.id &&
        row.channel === channel &&
        row.thresholdPercent >= alert.thresholdPercent,
    );

  const results: CustomerLimitResult[] = [];
  for (const alert of alerts) {
    const { organizationId } = alert.customer;
    const config = routing.config(organizationId);
    for (const channel of routing.channels(organizationId)) {
      if (alreadySent(alert, channel)) {
        results.push({ alert, channel, outcome: "already_sent" });
        continue;
      }
      if (options.dryRun) {
        results.push({ alert, channel, outcome: "would_send" });
        continue;
      }
      const [claim] = await db
        .insert(customerLimitNotifications)
        .values({
          organizationId: alert.customer.organizationId,
          customerId: alert.customer.id,
          period: alert.period,
          thresholdPercent: alert.thresholdPercent,
          channel,
          spentUsd: alert.spentUsd,
          limitUsd: alert.limitUsd,
        })
        .onConflictDoNothing()
        .returning({ id: customerLimitNotifications.id });
      if (!claim) {
        results.push({ alert, channel, outcome: "already_sent" });
        continue;
      }
      const delivery = await deliverCustomerLimitAlert(alert, channel, config, {
        fetch: options.fetch,
        sendEmail: options.sendEmail,
        now,
      });
      if (delivery.ok) {
        results.push({
          alert,
          channel,
          outcome: "sent",
          ...(delivery.note && { error: delivery.note }),
        });
      } else {
        await db
          .delete(customerLimitNotifications)
          .where(eq(customerLimitNotifications.id, claim.id));
        results.push({
          alert,
          channel,
          outcome: "failed",
          error: delivery.error,
        });
      }
    }
  }
  return results;
}
