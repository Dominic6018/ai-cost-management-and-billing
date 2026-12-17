import { and, desc, eq, gte, ne, sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { TablesRelationalConfig } from "drizzle-orm/relations";
import { microsToDecimal, toMicros } from "@/lib/budget";
import {
  breakerChecks,
  decideBreaker,
  type BreakerDecision,
  type BreakerPolicy,
  type BreakerScope,
  type WindowActivity,
} from "@/lib/circuit-breaker";
import { projectUpdatedEntry, type AuditEntry } from "@/lib/audit";
import type { BreakerFormValues } from "@/lib/breaker-form";
import { audited, type AuditActor } from "./audit";
import { holdCounts } from "./budget-check";
import {
  auditLog,
  budgetReservations,
  circuitBreakers,
  projects,
  usageEvents,
  type CircuitBreaker,
  type Project,
} from "./schema";
import { inOrganization, type OrganizationScope } from "./scope";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;
type Writer = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "update"
>;

/** Who the audit log says opened or closed a breaker. */
export const BREAKER_ACTOR = "circuit breaker";

/** A project's breaker settings, or null when it's off. */
export function breakerPolicy(
  project: Pick<
    Project,
    | "breakerMode"
    | "breakerWindowSeconds"
    | "breakerMaxWindowSpendUsd"
    | "breakerMaxWindowRequests"
    | "breakerMaxStepUsd"
    | "breakerCooldownSeconds"
    | "breakerCustomerMaxWindowSpendUsd"
    | "breakerCustomerMaxWindowRequests"
    | "breakerProjectMaxWindowSpendUsd"
    | "breakerProjectMaxWindowRequests"
  >,
): BreakerPolicy | null {
  if (project.breakerMode === "off") return null;
  const micros = (usd: string | null) => (usd === null ? null : toMicros(usd));
  return {
    mode: project.breakerMode,
    windowSeconds: project.breakerWindowSeconds,
    maxWindowSpendMicros: micros(project.breakerMaxWindowSpendUsd),
    maxWindowRequests: project.breakerMaxWindowRequests,
    maxStepMicros: micros(project.breakerMaxStepUsd),
    cooldownSeconds: project.breakerCooldownSeconds,
    wider: {
      customer: {
        maxWindowSpendMicros: micros(project.breakerCustomerMaxWindowSpendUsd),
        maxWindowRequests: project.breakerCustomerMaxWindowRequests,
      },
      project: {
        maxWindowSpendMicros: micros(project.breakerProjectMaxWindowSpendUsd),
        maxWindowRequests: project.breakerProjectMaxWindowRequests,
      },
    },
  };
}

const usageInScope = (scope: BreakerScope, key: string): SQL | undefined =>
  scope === "run"
    ? eq(usageEvents.runId, key)
    : scope === "customer"
      ? eq(usageEvents.customerId, key)
      : undefined;

const holdsInScope = (scope: BreakerScope, key: string): SQL | undefined =>
  scope === "run"
    ? eq(budgetReservations.runId, key)
    : scope === "customer"
      ? eq(budgetReservations.customerId, key)
      : undefined;

/**
 * The scope's spend in the window (recorded usage since its start, plus
 * every hold that still counts, however old), its reservations in the
 * window, and the probes made since it went half-open. Nothing from
 * before `resetAt` counts: a reset starts the window afresh.
 */
export async function windowActivity(
  db: Database,
  projectId: string,
  scope: { scope: BreakerScope; key: string },
  windowSeconds: number,
  halfOpenAt: Date | null,
  now: Date,
  resetAt: Date | null = null,
): Promise<WindowActivity> {
  const windowStart = new Date(now.getTime() - windowSeconds * 1000);
  const since = resetAt && resetAt > windowStart ? resetAt : windowStart;
  const [used] = await db
    .select({
      usd: sql<string>`coalesce(sum(${usageEvents.costUsd}), 0)::numeric(14, 6)::text`,
    })
    .from(usageEvents)
    .where(
      and(
        eq(usageEvents.projectId, projectId),
        gte(usageEvents.occurredAt, since),
        usageInScope(scope.scope, scope.key),
      ),
    );
  const probeSince = halfOpenAt ?? now;
  const [holds] = await db
    .select({
      heldUsd: sql<string>`coalesce(sum(${budgetReservations.amountUsd}) filter (where ${holdCounts(now)}), 0)::numeric(14, 6)::text`,
      requests: sql<number>`count(*) filter (where ${budgetReservations.createdAt} >= ${since.toISOString()}::timestamptz)::int`,
      probesMade: sql<number>`count(*) filter (where ${budgetReservations.createdAt} >= ${probeSince.toISOString()}::timestamptz)::int`,
      probesInFlight: sql<number>`count(*) filter (where ${budgetReservations.createdAt} >= ${probeSince.toISOString()}::timestamptz and ${holdCounts(now)})::int`,
    })
    .from(budgetReservations)
    .where(
      and(
        eq(budgetReservations.projectId, projectId),
        // Holds that still count, and anything made in the window.
        sql`(${holdCounts(now)} or ${budgetReservations.createdAt} >= ${since.toISOString()}::timestamptz)`,
        resetAt ? gte(budgetReservations.createdAt, resetAt) : undefined,
        holdsInScope(scope.scope, scope.key),
      ),
    );
  return {
    spendMicros: toMicros(used.usd) + toMicros(holds.heldUsd),
    requests: holds.requests,
    probesMade: halfOpenAt ? holds.probesMade : 0,
    probesInFlight: halfOpenAt ? holds.probesInFlight : 0,
  };
}

/**
 * When an admin last reset the breaker. Kept in its evidence, and carried
 * through later trips, so activity from before it never counts again.
 */
function lastReset(row: CircuitBreaker | undefined): Date | null {
  const value = row?.evidence.resetAt;
  return typeof value === "string" ? new Date(value) : null;
}

export interface BreakerOutcome extends BreakerDecision {
  scope: BreakerScope;
  key: string;
  mode: BreakerPolicy["mode"];
}

/**
 * Decides the breaker for one reservation, in every scope it belongs to,
 * and saves what changed in each, with its audit entry. In enforce mode a
 * refusal in any scope refuses the reservation; the outcome returned is
 * the narrowest refusing scope's, or else the narrowest scope's. Call
 * inside the reservation's transaction, after the project's row is
 * locked: that lock is what makes every instance see and change the same
 * state.
 *
 * A half-open scope's probe is a reservation made since it went
 * half-open, so when another scope or a budget refuses, no reservation is
 * made and the probe is still there for the next step.
 */
export async function evaluateBreaker(
  tx: Writer,
  project: { id: string; organizationId: string },
  policy: BreakerPolicy,
  request: { runId?: string; customerId?: string; estimateMicros: bigint },
  now: Date,
): Promise<BreakerOutcome> {
  const outcomes: BreakerOutcome[] = [];
  for (const check of breakerChecks(policy, request)) {
    outcomes.push(
      await evaluateScope(
        tx,
        project,
        check.policy,
        { scope: check.scope, key: check.key },
        request.estimateMicros,
        now,
      ),
    );
  }
  return outcomes.find((o) => o.refuse) ?? outcomes[0];
}

/** The breaker of one scope: decided, and what changed saved and audited. */
async function evaluateScope(
  tx: Writer,
  project: { id: string; organizationId: string },
  policy: BreakerPolicy,
  target: { scope: BreakerScope; key: string },
  estimateMicros: bigint,
  now: Date,
): Promise<BreakerOutcome> {
  const [row] = await tx
    .select()
    .from(circuitBreakers)
    .where(
      and(
        eq(circuitBreakers.projectId, project.id),
        eq(circuitBreakers.scope, target.scope),
        eq(circuitBreakers.scopeKey, target.key),
      ),
    );
  const resetAt = lastReset(row);
  const activity = await windowActivity(
    tx,
    project.id,
    target,
    policy.windowSeconds,
    row?.state === "half_open" ? row.halfOpenAt : null,
    now,
    resetAt,
  );
  const decision = decideBreaker(
    policy,
    row ?? null,
    activity,
    estimateMicros,
    now,
  );
  const outcome = { ...decision, ...target, mode: policy.mode };
  if (!decision.transition) return outcome;

  const tripping =
    decision.transition === "opened" || decision.transition === "reopened";
  const evidence = {
    windowSeconds: policy.windowSeconds,
    windowSpendUsd: microsToDecimal(activity.spendMicros),
    windowRequests: activity.requests,
    estimateUsd: microsToDecimal(estimateMicros),
    maxWindowSpendUsd:
      policy.maxWindowSpendMicros === null
        ? null
        : microsToDecimal(policy.maxWindowSpendMicros),
    maxWindowRequests: policy.maxWindowRequests,
    maxStepUsd:
      policy.maxStepMicros === null
        ? null
        : microsToDecimal(policy.maxStepMicros),
    ...(resetAt && { resetAt: resetAt.toISOString() }),
  };
  const state = {
    state: decision.state,
    retryAt: decision.retryAt,
    halfOpenAt: decision.halfOpenAt,
    updatedAt: now,
    ...(tripping && {
      mode: policy.mode as "monitor" | "enforce",
      reasons: decision.reasons,
      evidence,
      openedAt: now,
      closedAt: null,
      notifiedAt: null,
    }),
    ...(decision.transition === "closed" && { closedAt: now }),
  };
  if (row) {
    await tx
      .update(circuitBreakers)
      .set({
        ...state,
        ...(tripping && { trips: sql`${circuitBreakers.trips} + 1` }),
      })
      .where(eq(circuitBreakers.id, row.id));
  } else {
    // Only a trip creates a row: a closed breaker that never tripped has
    // nothing to remember.
    await tx.insert(circuitBreakers).values({
      projectId: project.id,
      scope: target.scope,
      scopeKey: target.key,
      mode: policy.mode as "monitor" | "enforce",
      reasons: decision.reasons,
      evidence,
      openedAt: now,
      ...state,
    });
  }
  if (tripping || decision.transition === "closed") {
    await tx.insert(auditLog).values({
      actorUserId: null,
      actorLabel: BREAKER_ACTOR,
      organizationId: project.organizationId,
      occurredAt: now,
      action: tripping ? "circuit.opened" : "circuit.closed",
      target: target.scope === "project" ? "project" : target.key,
      details: {
        projectId: project.id,
        scope: target.scope,
        mode: policy.mode,
        ...(tripping && { reasons: decision.reasons, ...evidence }),
      },
    });
  }
  return outcome;
}

export interface BreakerRow extends CircuitBreaker {
  projectName: string;
}

/** Breakers in the scope that have tripped, open ones first, newest first. */
export async function listBreakers(
  db: Database,
  scope: OrganizationScope,
  { limit = 50 }: { limit?: number } = {},
): Promise<BreakerRow[]> {
  const rows = await db
    .select({ breaker: circuitBreakers, projectName: projects.name })
    .from(circuitBreakers)
    .innerJoin(projects, eq(projects.id, circuitBreakers.projectId))
    .where(inOrganization(scope))
    .orderBy(
      desc(ne(circuitBreakers.state, "closed")),
      desc(circuitBreakers.openedAt),
    )
    .limit(limit);
  return rows.map(({ breaker, projectName }) => ({ ...breaker, projectName }));
}

type Change<T> = { result: T; entry: AuditEntry | null };

export type ResetBreakerResult =
  { ok: true; breaker: CircuitBreaker } | { ok: false; error: "not_found" };

/**
 * Closes an open or half-open breaker by hand, for a false positive or
 * once the cause is fixed, and starts its window afresh, so the activity
 * that tripped it can't trip it again. Budgets still count all of it.
 * Takes the project's lock, like reservations, so it can't interleave
 * with one. Only in the actor's organization.
 */
export function resetBreaker<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
>(
  db: Pick<PgDatabase<TQueryResult, TFullSchema, TSchema>, "transaction">,
  actor: AuditActor,
  scope: OrganizationScope,
  breakerId: string,
  now: Date = new Date(),
): Promise<ResetBreakerResult> {
  return audited(db, actor, async (tx): Promise<Change<ResetBreakerResult>> => {
    const notFound = {
      result: { ok: false, error: "not_found" } as const,
      entry: null,
    };
    const [found] = await tx
      .select({ projectId: circuitBreakers.projectId })
      .from(circuitBreakers)
      .innerJoin(projects, eq(projects.id, circuitBreakers.projectId))
      .where(and(eq(circuitBreakers.id, breakerId), inOrganization(scope)));
    if (!found) return notFound;
    await tx
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, found.projectId))
      // The reservations' lock; like it, it leaves usage ingestion alone.
      .for("no key update");
    const [breaker] = await tx
      .update(circuitBreakers)
      .set({
        state: "closed",
        retryAt: null,
        halfOpenAt: null,
        closedAt: now,
        updatedAt: now,
        evidence: sql`${circuitBreakers.evidence} || jsonb_build_object('resetAt', ${now.toISOString()}::text)`,
      })
      .where(
        and(
          eq(circuitBreakers.id, breakerId),
          ne(circuitBreakers.state, "closed"),
        ),
      )
      .returning();
    if (!breaker) return notFound;
    return {
      result: { ok: true, breaker } as const,
      entry: {
        action: "circuit.reset",
        target: breaker.scope === "project" ? "project" : breaker.scopeKey,
        details: { projectId: breaker.projectId, scope: breaker.scope },
      },
    };
  });
}

export type SaveBreakerResult =
  { ok: true; project: Project } | { ok: false; error: "not_found" };

/**
 * Saves a project's breaker settings, audited as a project change with
 * the fields that differ. Only a project in the actor's organization.
 */
export function saveBreakerSettings<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
>(
  db: Pick<PgDatabase<TQueryResult, TFullSchema, TSchema>, "transaction">,
  actor: AuditActor,
  scope: OrganizationScope,
  projectId: string,
  values: BreakerFormValues,
): Promise<SaveBreakerResult> {
  return audited(db, actor, async (tx): Promise<Change<SaveBreakerResult>> => {
    const [before] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), inOrganization(scope)))
      // No key column changes, so this needn't block usage ingestion.
      .for("no key update");
    if (!before) {
      return { result: { ok: false, error: "not_found" }, entry: null };
    }
    const [project] = await tx
      .update(projects)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(projects.id, projectId))
      .returning();
    return {
      result: { ok: true, project },
      entry: projectUpdatedEntry(before, project),
    };
  });
}
