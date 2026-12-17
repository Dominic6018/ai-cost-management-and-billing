import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type {
  BudgetCheckInputs,
  CustomerInputs,
  RunLimitInputs,
} from "@/lib/budget-check";
import { spendWindows } from "@/lib/spend";
import {
  billingCustomers,
  billingPlans,
  billingSubscriptions,
  budgetReservations,
  projects,
  runStops,
  usageEvents,
  usageSpendRollups,
} from "./schema";

/** Any Drizzle Postgres database, so callers and tests can pass their own. */
type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;

/**
 * Holds that count like spend at `now`: unexpired ones, and ones settled
 * by usage that has no price yet, whose real cost is unknown.
 */
export function holdCounts(now: Date) {
  return sql`((${budgetReservations.status} = 'held' and ${budgetReservations.expiresAt} > ${now.toISOString()}::timestamptz) or ${budgetReservations.status} = 'awaiting_price')`;
}

/**
 * A project's caps, this UTC month's spend (counted like the dashboard,
 * from the start of the month) and, given a run ID, that run's total
 * spend across all time. One query. The month's spend comes from
 * usage_spend_rollups, which a trigger keeps equal to usage_events, so it
 * costs the same however much usage the month has; the run's spend uses
 * the (project_id, run_id) index. Undefined when the project doesn't exist.
 */
export async function getBudgetCheckInputs(
  db: Database,
  projectId: string,
  runId: string | undefined,
  now: Date = new Date(),
  customerId?: string,
): Promise<BudgetCheckInputs | undefined> {
  // postgres-js doesn't serialize Date objects in raw sql, so pass ISO text.
  const monthStart = spendWindows(now).month.toISOString();
  const month = monthStart.slice(0, 10);
  // Filter by the project ID as a parameter rather than correlating with
  // the outer row: in a single-table select Drizzle renders columns
  // unqualified, so `projects.id` would resolve to `usage_events.id` here.
  const sum = (where: ReturnType<typeof sql>) =>
    sql<string>`(select coalesce(sum(${usageEvents.costUsd}), 0)::numeric(14, 6)::text from ${usageEvents} where ${usageEvents.projectId} = ${projectId}::uuid and ${where})`;

  // Holds from POST /api/budget/reserve count like spend (see holdCounts).
  const held = (where: ReturnType<typeof sql>) =>
    sql<string>`(select coalesce(sum(${budgetReservations.amountUsd}), 0)::numeric(14, 6)::text from ${budgetReservations} where ${budgetReservations.projectId} = ${projectId}::uuid and ${holdCounts(now)} and ${where})`;

  const [row] = await db
    .select({
      monthlyBudgetUsd: projects.monthlyBudgetUsd,
      runBudgetUsd: projects.runBudgetUsd,
      runMaxSteps: projects.runMaxSteps,
      runMaxSeconds: projects.runMaxSeconds,
      // Every customer's rollup for this month, and none for later ones,
      // which only usage reported ahead of time could have.
      monthSpentUsd: sql<string>`(select coalesce(sum(${usageSpendRollups.costUsd}), 0)::numeric(14, 6)::text from ${usageSpendRollups} where ${usageSpendRollups.projectId} = ${projectId}::uuid and ${usageSpendRollups.month} >= ${month}::date)`,
      runSpentUsd:
        runId === undefined
          ? sql<null>`null`
          : sum(sql`${usageEvents.runId} = ${runId}`),
      monthHeldUsd: held(sql`true`),
      runHeldUsd:
        runId === undefined
          ? sql<null>`null`
          : held(sql`${budgetReservations.runId} = ${runId}`),
    })
    .from(projects)
    .where(eq(projects.id, projectId));
  if (!row) return undefined;
  const { runMaxSteps, runMaxSeconds, ...caps } = row;
  return {
    ...caps,
    ...(runId !== undefined && {
      runLimits: await getRunLimitInputs(db, projectId, runId, {
        maxSteps: runMaxSteps,
        maxSeconds: runMaxSeconds,
      }),
    }),
    ...(customerId !== undefined && {
      customer: await getCustomerInputs(db, projectId, customerId, now),
    }),
  };
}

/**
 * A run's active stop, and its reservations since it was last resumed:
 * how many, and when the first was made. Resuming restarts the count
 * and the clock; spend against the run budget is never reset.
 */
export async function getRunLimitInputs(
  db: Database,
  projectId: string,
  runId: string,
  caps: { maxSteps: number | null; maxSeconds: number | null },
): Promise<RunLimitInputs> {
  const [stop] = await db
    .select({ reason: runStops.reason, stoppedAt: runStops.stoppedAt })
    .from(runStops)
    .where(
      and(
        eq(runStops.projectId, projectId),
        eq(runStops.runId, runId),
        isNull(runStops.resumedAt),
      ),
    );
  const resumed = sql`(select max(${runStops.resumedAt}) from ${runStops} where ${runStops.projectId} = ${projectId}::uuid and ${runStops.runId} = ${runId})`;
  const [steps] = await db
    .select({
      count: sql<number>`count(*)::int`,
      startedAt: sql<string | null>`min(${budgetReservations.createdAt})`,
    })
    .from(budgetReservations)
    .where(
      and(
        eq(budgetReservations.projectId, projectId),
        eq(budgetReservations.runId, runId),
        sql`${budgetReservations.createdAt} > coalesce(${resumed}, '-infinity'::timestamptz)`,
      ),
    );
  return {
    ...caps,
    steps: steps.count,
    startedAt: steps.startedAt === null ? null : new Date(steps.startedAt),
    stop: stop ?? null,
  };
}

/**
 * A customer's month against their plan's usage limit: the plan they're
 * on this UTC month, and their spend and unexpired holds across every
 * project in the project's organization. A customer that isn't a billing
 * customer, or has no plan, has no limit.
 */
export async function getCustomerInputs(
  db: Database,
  projectId: string,
  customerId: string,
  now: Date = new Date(),
): Promise<CustomerInputs> {
  const monthStart = spendWindows(now).month.toISOString();
  const month = monthStart.slice(0, 10);
  // Projects in the same organization as this one.
  const sameOrganization = sql`${projects.organizationId} = (select ${projects.organizationId} from ${projects} where ${projects.id} = ${projectId}::uuid)`;

  const [plan] = await db
    .select({
      slug: billingPlans.slug,
      limitUsd: billingPlans.monthlyUsageLimitUsd,
    })
    .from(billingCustomers)
    .innerJoin(
      billingSubscriptions,
      eq(billingSubscriptions.customerId, billingCustomers.id),
    )
    .innerJoin(billingPlans, eq(billingPlans.id, billingSubscriptions.planId))
    .where(
      and(
        sql`${billingCustomers.organizationId} = (select ${projects.organizationId} from ${projects} where ${projects.id} = ${projectId}::uuid)`,
        eq(billingCustomers.externalId, customerId),
        lte(billingSubscriptions.startsOn, month),
        or(
          isNull(billingSubscriptions.endsOn),
          gt(billingSubscriptions.endsOn, month),
        ),
      ),
    );
  // From the rollups, like the project's month (see getBudgetCheckInputs).
  const [spent] = await db
    .select({
      usd: sql<string>`coalesce(sum(${usageSpendRollups.costUsd}), 0)::numeric(14, 6)::text`,
    })
    .from(usageSpendRollups)
    .innerJoin(projects, eq(projects.id, usageSpendRollups.projectId))
    .where(
      and(
        sameOrganization,
        eq(usageSpendRollups.customerId, customerId),
        sql`${usageSpendRollups.month} >= ${month}::date`,
      ),
    );
  const [held] = await db
    .select({
      usd: sql<string>`coalesce(sum(${budgetReservations.amountUsd}), 0)::numeric(14, 6)::text`,
    })
    .from(budgetReservations)
    .innerJoin(projects, eq(projects.id, budgetReservations.projectId))
    .where(
      and(
        sameOrganization,
        eq(budgetReservations.customerId, customerId),
        holdCounts(now),
      ),
    );
  return {
    planSlug: plan?.slug ?? null,
    limitUsd: plan?.limitUsd ?? null,
    spentUsd: spent.usd,
    heldUsd: held.usd,
  };
}
