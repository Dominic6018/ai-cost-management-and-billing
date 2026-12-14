import { asc, desc, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { TablesRelationalConfig } from "drizzle-orm/relations";
import { microsToDecimal } from "@/lib/budget";
import {
  reconciliationLines as toLines,
  type ReconcileReport,
  type ReconciledProvider,
  type RunStatus,
} from "@/lib/reconcile";
import {
  reconciliationLines,
  reconciliationRuns,
  type ReconciliationLine,
  type ReconciliationRun,
} from "./schema";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;

export interface SaveReconciliation {
  provider: ReconciledProvider;
  /** First day, YYYY-MM-DD (UTC). */
  from: string;
  /** The day after the last, YYYY-MM-DD (UTC). */
  to: string;
  tolerancePercent: number;
  source: "api" | "file";
  report: ReconcileReport;
}

/**
 * Stores a reconciliation, replacing any earlier one for the same
 * provider and period, lines included, in one transaction. Only the
 * reconciliation tables are written: usage is never changed.
 */
export async function saveReconciliation<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
>(
  db: Pick<PgDatabase<TQueryResult, TFullSchema, TSchema>, "transaction">,
  input: SaveReconciliation,
  now: Date = new Date(),
): Promise<{ id: string; status: RunStatus; lines: number }> {
  const lastDay = new Date(Date.parse(`${input.to}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const { lines, status } = toLines(input.report, input.provider, lastDay, now);
  const sum = (kinds: string[], pick: "billedMicros" | "recordedMicros") =>
    lines
      .filter((l) => kinds.includes(l.kind))
      .reduce((total, l) => total + l[pick], 0n);
  const values = {
    provider: input.provider,
    periodFrom: input.from,
    periodTo: input.to,
    tolerancePercent: input.tolerancePercent.toFixed(2),
    status,
    billedUsd: microsToDecimal(sum(["tokens", "web_search"], "billedMicros")),
    recordedUsd: microsToDecimal(
      sum(["tokens", "web_search"], "recordedMicros"),
    ),
    unsupportedUsd: microsToDecimal(sum(["other"], "billedMicros")),
    source: input.source,
    ranAt: now,
  };
  return db.transaction(async (tx) => {
    const [run] = await tx
      .insert(reconciliationRuns)
      .values(values)
      .onConflictDoUpdate({
        target: [
          reconciliationRuns.provider,
          reconciliationRuns.periodFrom,
          reconciliationRuns.periodTo,
        ],
        set: {
          tolerancePercent: values.tolerancePercent,
          status: values.status,
          billedUsd: values.billedUsd,
          recordedUsd: values.recordedUsd,
          unsupportedUsd: values.unsupportedUsd,
          source: values.source,
          ranAt: values.ranAt,
        },
      })
      .returning({ id: reconciliationRuns.id });
    await tx
      .delete(reconciliationLines)
      .where(eq(reconciliationLines.runId, run.id));
    if (lines.length > 0) {
      await tx.insert(reconciliationLines).values(
        lines.map((line) => ({
          runId: run.id,
          kind: line.kind,
          day: line.day,
          model: line.model,
          billedUsd: microsToDecimal(line.billedMicros),
          recordedUsd: microsToDecimal(line.recordedMicros),
          diffUsd: microsToDecimal(line.diffMicros),
          status: line.status,
        })),
      );
    }
    return { id: run.id, status, lines: lines.length };
  });
}

/** Stored reconciliations, most recently run first; at most `limit`. */
export async function listReconciliations(
  db: Database,
  { limit = 100 }: { limit?: number } = {},
): Promise<ReconciliationRun[]> {
  return db
    .select()
    .from(reconciliationRuns)
    .orderBy(desc(reconciliationRuns.ranAt), asc(reconciliationRuns.provider))
    .limit(limit);
}

/** One stored reconciliation and its lines, differences first. */
export async function getReconciliation(
  db: Database,
  id: string,
): Promise<{ run: ReconciliationRun; lines: ReconciliationLine[] } | null> {
  const [run] = await db
    .select()
    .from(reconciliationRuns)
    .where(eq(reconciliationRuns.id, id));
  if (!run) return null;
  const lines = await db
    .select()
    .from(reconciliationLines)
    .where(eq(reconciliationLines.runId, id))
    .orderBy(
      sql`case ${reconciliationLines.status} when 'different' then 0 when 'pending' then 1 when 'unsupported' then 2 else 3 end`,
      sql`${reconciliationLines.day} nulls last`,
      asc(reconciliationLines.model),
    );
  return { run, lines };
}
