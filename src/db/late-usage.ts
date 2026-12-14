import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { monthlyCharges, nextMonth, parseSignedDecimal } from "@/lib/billing";
import {
  billingCustomers,
  billingLedgerEntries,
  billingPlans,
  projects,
  usageEvents,
} from "./schema";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;

export interface LateUsageRow {
  customerId: string;
  externalId: string;
  name: string;
  /** The month charged, e.g. "2026-11-01". */
  month: string;
  /** The AI API cost of the month's usage now. */
  costMicros: bigint;
  /** What its usage entries billed so far. */
  billedMicros: bigint;
  /** What charging the month again would bill now. */
  dueMicros: bigint;
  /** Requests still unpriced, which hold the true-up back. */
  unpriced: number;
}

/**
 * Charged months, among `months` (each "YYYY-MM-01"), whose usage now
 * owes more than was billed for it: usage recorded after the month was
 * charged. Charging the month again bills the difference. Read-only.
 */
export async function findLateUsage(
  db: Database,
  scope: { organizationId: string },
  months: string[],
): Promise<LateUsageRow[]> {
  if (months.length === 0) return [];
  const charged = await db
    .select({
      customerId: billingLedgerEntries.customerId,
      externalId: billingCustomers.externalId,
      name: billingCustomers.name,
      month: sql<string>`${billingLedgerEntries.period}::text`,
      planId: sql<string>`min(${billingLedgerEntries.planId}::text)`,
      billed: sql<string>`coalesce(sum(${billingLedgerEntries.amountUsd}) filter (where ${billingLedgerEntries.kind} in ('usage_charge', 'usage_true_up')), 0)::text`,
    })
    .from(billingLedgerEntries)
    .innerJoin(
      billingCustomers,
      eq(billingCustomers.id, billingLedgerEntries.customerId),
    )
    .where(
      and(
        eq(billingLedgerEntries.organizationId, scope.organizationId),
        inArray(billingLedgerEntries.period, months),
        inArray(billingLedgerEntries.kind, [
          "plan_fee",
          "usage_charge",
          "usage_true_up",
        ]),
      ),
    )
    .groupBy(
      billingLedgerEntries.customerId,
      billingCustomers.externalId,
      billingCustomers.name,
      billingLedgerEntries.period,
    );
  if (charged.length === 0) return [];

  const plans = new Map(
    (
      await db
        .select()
        .from(billingPlans)
        .where(
          inArray(
            billingPlans.id,
            charged.map((c) => c.planId),
          ),
        )
    ).map((plan) => [plan.id, plan]),
  );

  const sorted = [...months].sort();
  const usageMonth = sql<string>`to_char(date_trunc('month', ${usageEvents.occurredAt} at time zone 'UTC'), 'YYYY-MM-DD')`;
  const used = await db
    .select({
      customerId: usageEvents.customerId,
      month: usageMonth,
      cost: sql<string>`coalesce(sum(${usageEvents.costUsd}), 0)::text`,
      unpriced: sql<number>`count(*) filter (where ${usageEvents.pricingStatus} = 'unpriced')::int`,
    })
    .from(usageEvents)
    .innerJoin(projects, eq(projects.id, usageEvents.projectId))
    .where(
      and(
        eq(projects.organizationId, scope.organizationId),
        inArray(
          usageEvents.customerId,
          charged.map((c) => c.externalId),
        ),
        gte(usageEvents.occurredAt, new Date(`${sorted[0]}T00:00:00Z`)),
        lt(
          usageEvents.occurredAt,
          new Date(`${nextMonth(sorted[sorted.length - 1])}T00:00:00Z`),
        ),
      ),
    )
    .groupBy(usageEvents.customerId, usageMonth);
  const usage = new Map(
    used.map((u) => [`${u.customerId}\u0000${u.month}`, u]),
  );

  const rows: LateUsageRow[] = [];
  for (const c of charged) {
    const plan = plans.get(c.planId);
    const u = usage.get(`${c.externalId}\u0000${c.month}`);
    if (!plan || !u) continue;
    const costMicros = parseSignedDecimal(u.cost);
    const billedMicros = parseSignedDecimal(c.billed);
    const dueMicros =
      monthlyCharges(plan, costMicros).billableUsageMicros - billedMicros;
    if (dueMicros <= 0n) continue;
    rows.push({
      customerId: c.customerId,
      externalId: c.externalId,
      name: c.name,
      month: c.month,
      costMicros,
      billedMicros,
      dueMicros,
      unpriced: u.unpriced,
    });
  }
  return rows.sort(
    (a, b) =>
      b.month.localeCompare(a.month) ||
      a.externalId.localeCompare(b.externalId),
  );
}
