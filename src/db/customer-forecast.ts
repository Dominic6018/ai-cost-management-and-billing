import {
  and,
  desc,
  eq,
  gt,
  gte,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { earliestWindowStart, spendWindows } from "@/lib/spend";
import {
  billingCustomers,
  billingPlans,
  billingSubscriptions,
  projects,
  usageEvents,
} from "./schema";
import { forecastSums } from "./spend";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;

export interface CustomerForecastInputs {
  /** The usage customerId. */
  customerId: string;
  /** Spend this UTC month, and over the forecast's pace window. */
  month: string;
  last7FullDays: string;
  paceDaysUsd: string[];
  earliestUsageAt: Date | null;
  /** This month's plan and its usage limit, for a billing customer. */
  planSlug: string | null;
  limitUsd: string | null;
}

/**
 * Each customer's spend this month and recent pace, across the
 * organization's projects, for the month-end forecast and the day their
 * plan's usage limit runs out. Customers with no usage in the last 30
 * days have nothing to forecast and are left out. Highest month first.
 */
export async function getCustomerForecastInputs(
  db: Database,
  scope: { organizationId: string },
  now: Date = new Date(),
): Promise<CustomerForecastInputs[]> {
  const windows = spendWindows(now);
  const { sumSince, sumPace, paceDays, earliest } = forecastSums(now);
  const monthSum = sumSince(windows.month);
  const rows = await db
    .select({
      customerId: usageEvents.customerId,
      month: sql<string>`${monthSum}::text`,
      last7FullDays: sql<string>`${sumPace}::text`,
      paceDays,
      earliest,
    })
    .from(usageEvents)
    .innerJoin(projects, eq(projects.id, usageEvents.projectId))
    .where(
      and(
        eq(projects.organizationId, scope.organizationId),
        isNotNull(usageEvents.customerId),
        gte(usageEvents.occurredAt, earliestWindowStart(windows)),
      ),
    )
    .groupBy(usageEvents.customerId)
    .orderBy(desc(monthSum), usageEvents.customerId);

  const month = windows.month.toISOString().slice(0, 10);
  const plans = new Map(
    (
      await db
        .select({
          customerId: billingCustomers.externalId,
          slug: billingPlans.slug,
          limitUsd: billingPlans.monthlyUsageLimitUsd,
        })
        .from(billingCustomers)
        .innerJoin(
          billingSubscriptions,
          eq(billingSubscriptions.customerId, billingCustomers.id),
        )
        .innerJoin(
          billingPlans,
          eq(billingPlans.id, billingSubscriptions.planId),
        )
        .where(
          and(
            eq(billingCustomers.organizationId, scope.organizationId),
            lte(billingSubscriptions.startsOn, month),
            or(
              isNull(billingSubscriptions.endsOn),
              gt(billingSubscriptions.endsOn, month),
            ),
          ),
        )
    ).map((plan) => [plan.customerId, plan]),
  );

  return rows.map((row) => {
    const customerId = row.customerId as string;
    const plan = plans.get(customerId);
    return {
      customerId,
      month: row.month,
      last7FullDays: row.last7FullDays,
      paceDaysUsd: row.paceDays.split(","),
      earliestUsageAt:
        row.earliest === null ? null : new Date(Number(row.earliest)),
      planSlug: plan?.slug ?? null,
      limitUsd: plan?.limitUsd ?? null,
    };
  });
}
