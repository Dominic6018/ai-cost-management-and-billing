import { and, asc, eq, gte, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { budgetReservations, projects, usageEvents } from "./schema";
import { inOrganization, type OrganizationScope } from "./scope";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;

/**
 * Where budget holds didn't go to plan, per project, for holds made since
 * `since`. Amounts are exact decimal strings.
 */
export interface ReservationHealthRow {
  projectId: string;
  projectName: string;
  /** Holds made in the period. */
  holds: number;
  /**
   * Past their expiry and never settled or released: the step may still
   * have spent, so its usage may yet arrive. No longer counted.
   */
  lapsed: number;
  lapsedUsd: string;
  /** Settled by usage with no price yet; still counted at the amount held. */
  awaitingPrice: number;
  awaitingPriceUsd: string;
  /** Settled by usage that cost more than was held, and by how much. */
  overruns: number;
  overrunUsd: string;
  /** Ended after their expiry: the step outlived its hold. */
  endedLate: number;
}

/**
 * One row per project with holds since `since`, in the scope, by project
 * name. Uses the (project_id, created_at) index; overruns compare the
 * settling usage's cost with the amount held.
 */
export async function getReservationHealth(
  db: Database,
  scope: OrganizationScope,
  since: Date,
  now: Date = new Date(),
): Promise<ReservationHealthRow[]> {
  const at = sql`${now.toISOString()}::timestamptz`;
  const r = budgetReservations;
  const over = sql`(${r.status} = 'settled' and ${usageEvents.costUsd} > ${r.amountUsd})`;
  const lapsed = sql`(${r.status} = 'held' and ${r.expiresAt} <= ${at})`;
  const awaiting = sql`(${r.status} = 'awaiting_price')`;
  const rows = await db
    .select({
      projectId: projects.id,
      projectName: projects.name,
      holds: sql<number>`count(*)::int`,
      lapsed: sql<number>`count(*) filter (where ${lapsed})::int`,
      lapsedUsd: sql<string>`coalesce(sum(${r.amountUsd}) filter (where ${lapsed}), 0)::numeric(14, 6)::text`,
      awaitingPrice: sql<number>`count(*) filter (where ${awaiting})::int`,
      awaitingPriceUsd: sql<string>`coalesce(sum(${r.amountUsd}) filter (where ${awaiting}), 0)::numeric(14, 6)::text`,
      overruns: sql<number>`count(*) filter (where ${over})::int`,
      overrunUsd: sql<string>`coalesce(sum(${usageEvents.costUsd} - ${r.amountUsd}) filter (where ${over}), 0)::numeric(14, 6)::text`,
      endedLate: sql<number>`count(*) filter (where ${r.endedAt} > ${r.expiresAt})::int`,
    })
    .from(r)
    .innerJoin(projects, eq(projects.id, r.projectId))
    .leftJoin(usageEvents, eq(usageEvents.id, r.usageEventId))
    .where(and(inOrganization(scope), gte(r.createdAt, since)))
    .groupBy(projects.id, projects.name)
    .orderBy(asc(projects.name));
  return rows;
}

/** Whether a row has anything worth a look. */
export function needsAttention(row: ReservationHealthRow): boolean {
  return (
    row.lapsed > 0 ||
    row.awaitingPrice > 0 ||
    row.overruns > 0 ||
    row.endedLate > 0
  );
}
