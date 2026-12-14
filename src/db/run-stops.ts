import { and, desc, eq, isNull } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { TablesRelationalConfig } from "drizzle-orm/relations";
import type { AuditEntry } from "@/lib/audit";
import { audited, type AuditActor } from "./audit";
import { projects, runStops, type RunStop } from "./schema";
import { inOrganization, type OrganizationScope } from "./scope";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;
type Change<T> = { result: T; entry: AuditEntry | null };

export interface RunStopRow extends RunStop {
  projectName: string;
}

/**
 * Stopped runs in the scope, active ones first, then newest first; at
 * most `limit`. Resumed stops stay listed as the record of what happened.
 */
export async function listRunStops(
  db: Database,
  scope: OrganizationScope,
  { limit = 50 }: { limit?: number } = {},
): Promise<RunStopRow[]> {
  const rows = await db
    .select({ stop: runStops, projectName: projects.name })
    .from(runStops)
    .innerJoin(projects, eq(projects.id, runStops.projectId))
    .where(inOrganization(scope))
    .orderBy(desc(isNull(runStops.resumedAt)), desc(runStops.stoppedAt))
    .limit(limit);
  return rows.map(({ stop, projectName }) => ({ ...stop, projectName }));
}

export type ResumeRunResult =
  { ok: true; stop: RunStop } | { ok: false; error: "not_found" };

/**
 * Resumes a stopped run: its next reservation is decided afresh, with its
 * step count and clock restarted. Its spend still counts against the run
 * budget, so a run stopped for money needs a larger budget to go on.
 * Only an active stop in the actor's organization can be resumed.
 */
export function resumeRun<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
>(
  db: Pick<PgDatabase<TQueryResult, TFullSchema, TSchema>, "transaction">,
  actor: AuditActor,
  scope: OrganizationScope,
  stopId: string,
  now: Date = new Date(),
): Promise<ResumeRunResult> {
  return audited(db, actor, async (tx): Promise<Change<ResumeRunResult>> => {
    const [found] = await tx
      .select({ id: runStops.id })
      .from(runStops)
      .innerJoin(projects, eq(projects.id, runStops.projectId))
      .where(
        and(
          eq(runStops.id, stopId),
          isNull(runStops.resumedAt),
          inOrganization(scope),
        ),
      );
    if (!found) {
      return {
        result: { ok: false, error: "not_found" } as const,
        entry: null,
      };
    }
    const [stop] = await tx
      .update(runStops)
      .set({ resumedAt: now, resumedBy: actor.label })
      .where(and(eq(runStops.id, stopId), isNull(runStops.resumedAt)))
      .returning();
    if (!stop) {
      return {
        result: { ok: false, error: "not_found" } as const,
        entry: null,
      };
    }
    return {
      result: { ok: true, stop } as const,
      entry: {
        action: "run.resumed",
        target: stop.runId,
        details: { projectId: stop.projectId, reason: stop.reason },
      },
    };
  });
}
