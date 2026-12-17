import { and, eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { TablesRelationalConfig } from "drizzle-orm/relations";
import {
  decideBudgetCheck,
  microsToDecimal,
  type BudgetCheckResult,
} from "@/lib/budget-check";
import { toMicros } from "@/lib/budget";
import type { ReserveRequest } from "@/lib/budget-reservations";
import { getBudgetCheckInputs } from "./budget-check";
import { breakerPolicy, evaluateBreaker } from "./circuit-breakers";
import {
  auditLog,
  billingCustomers,
  budgetReservations,
  projects,
  runStops,
  type BudgetReservation,
  type RunStopReason,
} from "./schema";

/** Who the audit log says stopped a run. */
export const ENFORCEMENT_ACTOR = "budget enforcement";

/**
 * Why a refusal stops the run for good (until resumed), or null when it
 * only refuses this step. Step and time limits always stop it; the run
 * budget only once recorded spend has used it up: a smaller step could
 * still fit, and holds can still be released.
 */
export function runStopReason(
  decision: BudgetCheckResult,
): RunStopReason | null {
  const run = decision.run;
  if (!run || run.stopped) return null;
  if (decision.reasons.includes("run_steps")) return "run_steps";
  if (decision.reasons.includes("run_duration")) return "run_duration";
  // Only recorded spend: holds can still be released, so a budget that's
  // only held up isn't used up.
  if (
    decision.reasons.includes("run_budget") &&
    run.capUsd !== null &&
    toMicros(run.spentUsd) >= toMicros(run.capUsd)
  ) {
    return "run_budget";
  }
  return null;
}

export type ReserveResult =
  | {
      ok: true;
      decision: BudgetCheckResult;
      /** The hold, or null when the request was denied. */
      reservation: BudgetReservation | null;
      /** True when this reservation id was already used. */
      replayed: boolean;
      /**
       * True when this request opened a circuit breaker, so its alert can
       * be sent once the transaction has committed.
       */
      breakerOpened?: boolean;
    }
  | { ok: false; error: "project_not_found" | "reservation_conflict" };

/**
 * Holds part of the project's budgets for a step, if it fits. The
 * project's row is locked for the length of the transaction, so concurrent
 * reservations for one project are decided one after another, each seeing
 * the holds before it. The lock is FOR NO KEY UPDATE: it excludes other
 * reservations, but not the FOR KEY SHARE that storing usage takes to
 * check its foreign key, so ingestion never waits for a reservation. Spend counts recorded usage plus unexpired holds.
 *
 * A reservation id is the caller's, unique per project: repeating it
 * returns the existing hold, and repeating it for a different amount or
 * run is a conflict.
 */
export async function reserveBudget<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
>(
  db: Pick<PgDatabase<TQueryResult, TFullSchema, TSchema>, "transaction">,
  projectId: string,
  request: ReserveRequest,
  now: Date = new Date(),
): Promise<ReserveResult> {
  return db.transaction(async (tx) => {
    const [project] = await tx
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .for("no key update");
    if (!project) return { ok: false, error: "project_not_found" } as const;
    // A customer's limit spans projects, so holds for one customer are
    // decided in turn too, whichever project they're made in.
    if (request.customerId !== undefined) {
      await tx
        .select({ id: billingCustomers.id })
        .from(billingCustomers)
        .where(
          and(
            eq(billingCustomers.externalId, request.customerId),
            sql`${billingCustomers.organizationId} = (select ${projects.organizationId} from ${projects} where ${projects.id} = ${projectId}::uuid)`,
          ),
        )
        .for("update");
    }

    const [existing] = await tx
      .select()
      .from(budgetReservations)
      .where(
        and(
          eq(budgetReservations.projectId, projectId),
          eq(budgetReservations.reservationKey, request.reservationId),
        ),
      );
    const inputs = await getBudgetCheckInputs(
      tx,
      projectId,
      request.runId,
      now,
      request.customerId,
    );
    if (!inputs) return { ok: false, error: "project_not_found" } as const;

    if (existing) {
      const same =
        existing.amountUsd === microsToDecimal(request.estimateMicros) &&
        (existing.runId ?? undefined) === request.runId &&
        (existing.customerId ?? undefined) === request.customerId;
      if (!same) return { ok: false, error: "reservation_conflict" } as const;
      // The hold already counts in `inputs`; report the budgets as they are.
      const held = existing.status === "held" && existing.expiresAt > now;
      return {
        ok: true,
        decision: {
          ...decideBudgetCheck(
            {
              estimateMicros: 0n,
              runId: request.runId,
              customerId: request.customerId,
            },
            inputs,
            now,
          ),
          allowed: held,
          reasons: [],
          estimatedCostUsd: existing.amountUsd,
        },
        reservation: existing,
        replayed: true,
        breakerOpened: false,
      } as const;
    }

    // The circuit breaker first: a rate limit in front of the budgets.
    const policy = breakerPolicy(project);
    const breaker = policy
      ? await evaluateBreaker(tx, project, policy, request, now)
      : null;
    const decision = decideBudgetCheck(request, inputs, now);
    const breakerOpened =
      breaker?.transition === "opened" || breaker?.transition === "reopened";
    if (breaker) {
      decision.circuit = {
        scope: breaker.scope,
        key: breaker.key,
        mode: breaker.mode === "enforce" ? "enforce" : "monitor",
        state: breaker.state,
        tripped: breaker.reasons,
        retryAt: breaker.retryAt?.toISOString() ?? null,
      };
      if (breaker.refuse && breaker.refusal) {
        decision.allowed = false;
        decision.reasons.push(breaker.refusal);
      }
    }
    if (!decision.allowed) {
      // A run that has reached a limit is stopped in the database, under
      // this lock, so every instance refuses it from now on, with a reason
      // an admin can read.
      const reason = request.runId ? runStopReason(decision) : null;
      if (reason && request.runId && decision.run) {
        const { runId, spentUsd, heldUsd, capUsd, steps, maxSteps } =
          decision.run;
        const details = {
          spentUsd,
          heldUsd,
          runBudgetUsd: capUsd,
          steps,
          maxSteps,
          startedAt: decision.run.startedAt,
          maxSeconds: decision.run.maxSeconds,
          refusedEstimateUsd: decision.estimatedCostUsd,
        };
        const [stop] = await tx
          .insert(runStops)
          .values({ projectId, runId, reason, details, stoppedAt: now })
          .onConflictDoNothing()
          .returning();
        if (stop) {
          await tx.insert(auditLog).values({
            actorUserId: null,
            actorLabel: ENFORCEMENT_ACTOR,
            organizationId: project.organizationId,
            occurredAt: now,
            action: "run.stopped",
            target: runId,
            details: { projectId, reason, ...details },
          });
          decision.run.stopped = {
            reason,
            stoppedAt: now.toISOString(),
          };
        }
      }
      return {
        ok: true,
        decision,
        reservation: null,
        replayed: false,
        breakerOpened,
      } as const;
    }
    const [reservation] = await tx
      .insert(budgetReservations)
      .values({
        projectId,
        reservationKey: request.reservationId,
        runId: request.runId ?? null,
        customerId: request.customerId ?? null,
        amountUsd: microsToDecimal(request.estimateMicros),
        expiresAt: new Date(now.getTime() + request.ttlSeconds * 1000),
        createdAt: now,
      })
      .returning();
    return {
      ok: true,
      decision,
      reservation,
      replayed: false,
      breakerOpened,
    } as const;
  });
}

/**
 * Ends a hold: "released" when the step didn't spend; "settled" when its
 * usage has been recorded, or "awaiting_price" when that usage has no
 * price yet, which keeps the hold counting until it's priced. Only a hold
 * that's still held changes, so this is safe to repeat and an
 * awaiting-price hold can't be released. A hold past its expiry no longer
 * counts, but can still be ended, so a step that outlived it is recorded
 * as settled late (`ended_at` after `expires_at`) rather than left
 * unresolved. Returns the reservation as it now is.
 */
export async function endReservation(
  db: Pick<PgDatabase<PgQueryResultHKT>, "select" | "update">,
  {
    projectId,
    reservationId,
    status,
    now = new Date(),
    usageEventId,
  }: {
    projectId: string;
    reservationId: string;
    status: "released" | "settled" | "awaiting_price";
    now?: Date;
    /** The usage that settled the hold. */
    usageEventId?: string;
  },
): Promise<BudgetReservation | undefined> {
  const match = and(
    eq(budgetReservations.projectId, projectId),
    eq(budgetReservations.reservationKey, reservationId),
  );
  const [ended] = await db
    .update(budgetReservations)
    .set({ status, endedAt: now, usageEventId: usageEventId ?? null })
    .where(and(match, eq(budgetReservations.status, "held")))
    .returning();
  if (ended) return ended;
  const [current] = await db.select().from(budgetReservations).where(match);
  return current;
}
