import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "execute">;

/** A project, month and customer whose rollup disagrees with its usage. */
export interface RollupDifference {
  projectId: string;
  month: string;
  customerId: string;
  /** What usage_events adds up to, and what the rollup says. */
  sourceUsd: string;
  rollupUsd: string;
  sourceEvents: number;
  rollupEvents: number;
}

/**
 * Every rollup that doesn't match usage_events to the micro-dollar and the
 * event, including either side missing. A full scan of usage: for
 * `npm run rollup:check` and tests, not for requests.
 */
export async function rollupDifferences(
  db: Database,
  { projectId }: { projectId?: string } = {},
): Promise<RollupDifference[]> {
  const only = projectId ? sql`where project_id = ${projectId}::uuid` : sql``;
  const rows = await db.execute(sql`
    with source as (
      select project_id,
             (date_trunc('month', occurred_at at time zone 'UTC'))::date as month,
             coalesce(customer_id, '') as customer_id,
             coalesce(sum(cost_usd), 0)::numeric(18, 6) as cost_usd,
             count(*)::int as events
      from usage_events ${only}
      group by 1, 2, 3
    ),
    rollup as (
      select project_id, month, customer_id, cost_usd, events
      from usage_spend_rollups ${only}
    )
    select coalesce(s.project_id, r.project_id)::text as "projectId",
           coalesce(s.month, r.month)::text as "month",
           coalesce(s.customer_id, r.customer_id) as "customerId",
           coalesce(s.cost_usd, 0)::numeric(18, 6)::text as "sourceUsd",
           coalesce(r.cost_usd, 0)::numeric(18, 6)::text as "rollupUsd",
           coalesce(s.events, 0) as "sourceEvents",
           coalesce(r.events, 0) as "rollupEvents"
    from source s
    full join rollup r
      on r.project_id = s.project_id
     and r.month = s.month
     and r.customer_id = s.customer_id
    where coalesce(s.cost_usd, 0) <> coalesce(r.cost_usd, 0)
       or coalesce(s.events, 0) <> coalesce(r.events, 0)
    order by 1, 2, 3`);
  return rows as unknown as RollupDifference[];
}
