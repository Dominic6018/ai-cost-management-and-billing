/**
 * The budget check an app calls before spending: may it spend about this
 * much now, given the project's monthly budget, its per-run budget and,
 * for a named customer, the monthly usage limit of the customer's plan?
 */

import { z } from "zod";
import { MAX_ATTRIBUTION_LENGTH } from "./attribution";
import { microsToDecimal, toMicros } from "./budget";

export { microsToDecimal };

/** The largest estimate accepted, in USD. */
export const MAX_ESTIMATE_USD = 1_000_000_000;

const AMOUNT = /^\d+(\.\d{1,6})?$/;

/**
 * A USD amount as a decimal string ("0.25") or a JSON number (0.25), with
 * up to six decimals, the precision costs are stored in.
 */
const estimate = z
  .union([z.string().trim(), z.number()])
  .transform((value, ctx) => {
    const text = typeof value === "number" ? String(value) : value;
    if (
      !AMOUNT.test(text) ||
      (typeof value === "number" && !Number.isFinite(value)) ||
      Number(text) > MAX_ESTIMATE_USD
    ) {
      ctx.addIssue({
        code: "custom",
        message: `Use a non-negative USD amount with up to 6 decimals, at most ${MAX_ESTIMATE_USD}, e.g. "0.25"`,
      });
      return z.NEVER;
    }
    return toMicros(text);
  });

/** Body of `POST /api/budget/check`; every field is optional. */
export const budgetCheckPayloadSchema = z
  .object({
    estimatedCostUsd: estimate.optional(),
    runId: z.string().trim().min(1).max(MAX_ATTRIBUTION_LENGTH).optional(),
    customerId: z.string().trim().min(1).max(MAX_ATTRIBUTION_LENGTH).optional(),
  })
  .strict();

export interface BudgetCheckRequest {
  /** Micro-dollars; 0 when no estimate was given. */
  estimateMicros: bigint;
  runId?: string;
  /** The customer the spending is for, to check their plan's limit. */
  customerId?: string;
}

export type ParseBudgetCheckResult =
  | { ok: true; request: BudgetCheckRequest }
  | { ok: false; fieldErrors: Record<string, string[]>; formErrors: string[] };

export function parseBudgetCheckPayload(body: unknown): ParseBudgetCheckResult {
  const result = budgetCheckPayloadSchema.safeParse(body);
  if (!result.success) {
    const { fieldErrors, formErrors } = z.flattenError(result.error);
    return { ok: false, fieldErrors, formErrors };
  }
  return {
    ok: true,
    request: {
      estimateMicros: result.data.estimatedCostUsd ?? 0n,
      ...(result.data.runId && { runId: result.data.runId }),
      ...(result.data.customerId && { customerId: result.data.customerId }),
    },
  };
}

export interface CapCheck {
  /** Null when no cap is set, which never denies. */
  capUsd: string | null;
  /** Recorded spend. */
  spentUsd: string;
  /** Unexpired reservations, which count like spend. */
  heldUsd: string;
  /** Negative when over the cap; null without a cap. */
  remainingUsd: string | null;
  allowed: boolean;
}

/**
 * Whether `estimateMicros` more fits under a cap. Nothing left (spend at
 * or over the cap, as the dashboard's "over" at exactly 100%) denies even
 * a zero estimate; otherwise the estimate may use up exactly what's left.
 */
export function checkCap(
  spentMicros: bigint,
  capMicros: bigint | null,
  estimateMicros: bigint,
  heldMicros: bigint = 0n,
): CapCheck {
  const spentUsd = microsToDecimal(spentMicros);
  const heldUsd = microsToDecimal(heldMicros);
  if (capMicros === null) {
    return {
      capUsd: null,
      spentUsd,
      heldUsd,
      remainingUsd: null,
      allowed: true,
    };
  }
  const remaining = capMicros - spentMicros - heldMicros;
  return {
    capUsd: microsToDecimal(capMicros),
    spentUsd,
    heldUsd,
    remainingUsd: microsToDecimal(remaining),
    allowed: remaining > 0n && estimateMicros <= remaining,
  };
}

export type DenyReason =
  | "monthly_budget"
  | "run_budget"
  | "customer_limit"
  | "run_stopped"
  | "run_steps"
  | "run_duration"
  | "circuit_open"
  | "circuit_probing";

/** The spend circuit breaker's view of a reservation; see circuit-breaker.ts. */
export interface CircuitCheck {
  /** The scope it judged: the run, else the customer, else the project. */
  scope: "project" | "customer" | "run";
  key: string;
  mode: "monitor" | "enforce";
  state: "closed" | "open" | "half_open";
  /** Why it tripped, when this request tripped it. */
  tripped: string[];
  /** When an open breaker lets a probe through. */
  retryAt: string | null;
}

/** A run's steps and age against the project's run limits. */
export interface RunLimitInputs {
  /** Null without a cap. */
  maxSteps: number | null;
  maxSeconds: number | null;
  /** Reservations made for the run, since it was last resumed. */
  steps: number;
  /** When the first of them was made; null before any. */
  startedAt: Date | null;
  /** The run's active stop, if it has been stopped. */
  stop: { reason: string; stoppedAt: Date } | null;
}

/** The limits part of a run's answer. */
export interface RunLimitCheck {
  steps: number;
  maxSteps: number | null;
  startedAt: string | null;
  maxSeconds: number | null;
  /** Why the run was stopped and when; null while it isn't. */
  stopped: { reason: string; stoppedAt: string } | null;
}

/**
 * Which run limits refuse the next step: an active stop; a step count
 * already at its cap (the next step would pass it); or a run older than
 * its time cap. The time is counted from the run's first reservation.
 */
export function runLimitReasons(
  limits: RunLimitInputs,
  now: Date,
): DenyReason[] {
  const reasons: DenyReason[] = [];
  if (limits.stop) reasons.push("run_stopped");
  if (limits.maxSteps !== null && limits.steps >= limits.maxSteps) {
    reasons.push("run_steps");
  }
  if (
    limits.maxSeconds !== null &&
    limits.startedAt !== null &&
    now.getTime() - limits.startedAt.getTime() > limits.maxSeconds * 1000
  ) {
    reasons.push("run_duration");
  }
  return reasons;
}

/** A named customer's month, against their plan's usage limit. */
export interface CustomerInputs {
  /** The plan the customer is on this month; null without one. */
  planSlug: string | null;
  /** Null without a plan, or when the plan sets no limit. */
  limitUsd: string | null;
  /** This UTC month, across the organization's projects. */
  spentUsd: string;
  heldUsd: string;
}

export interface BudgetCheckInputs {
  /** Exact decimal strings, as Postgres returns them. */
  monthlyBudgetUsd: string | null;
  runBudgetUsd: string | null;
  monthSpentUsd: string;
  /** Null when the request named no run. */
  runSpentUsd: string | null;
  /** Unexpired reservations: all of the project's, and the run's. */
  monthHeldUsd?: string;
  runHeldUsd?: string | null;
  /** Null when the request named no customer. */
  customer?: CustomerInputs | null;
  /** The run's steps, age and stop; absent without a runId. */
  runLimits?: RunLimitInputs | null;
}

export interface BudgetCheckResult {
  allowed: boolean;
  /** Why it was denied; empty when allowed. */
  reasons: DenyReason[];
  estimatedCostUsd: string;
  /** This UTC month against the monthly budget. */
  month: CapCheck & { period: string };
  /** The named run against its budget and limits; null without a runId. */
  run: (CapCheck & RunLimitCheck & { runId: string }) | null;
  /**
   * The named customer against their plan's monthly usage limit; null
   * without a customerId. Never denies without a plan or a limit.
   */
  customer: (CapCheck & { customerId: string; plan: string | null }) | null;
  /** Only on reservations, when the project's breaker is on. */
  circuit?: CircuitCheck | null;
}

/** The answer for a request, given the project's caps and spend. */
export function decideBudgetCheck(
  request: BudgetCheckRequest,
  inputs: BudgetCheckInputs,
  now: Date,
): BudgetCheckResult {
  const cap = (usd: string | null) => (usd === null ? null : toMicros(usd));
  const month = checkCap(
    toMicros(inputs.monthSpentUsd),
    cap(inputs.monthlyBudgetUsd),
    request.estimateMicros,
    toMicros(inputs.monthHeldUsd ?? "0"),
  );
  const run =
    request.runId !== undefined && inputs.runSpentUsd !== null
      ? checkCap(
          toMicros(inputs.runSpentUsd),
          cap(inputs.runBudgetUsd),
          request.estimateMicros,
          toMicros(inputs.runHeldUsd ?? "0"),
        )
      : null;
  const customer =
    request.customerId !== undefined && inputs.customer
      ? checkCap(
          toMicros(inputs.customer.spentUsd),
          cap(inputs.customer.limitUsd),
          request.estimateMicros,
          toMicros(inputs.customer.heldUsd),
        )
      : null;
  const limits = inputs.runLimits ?? null;
  const runReasons =
    run && limits ? runLimitReasons(limits, now) : ([] as DenyReason[]);
  const reasons: DenyReason[] = [];
  if (!month.allowed) reasons.push("monthly_budget");
  if (run && !run.allowed) reasons.push("run_budget");
  reasons.push(...runReasons);
  if (customer && !customer.allowed) reasons.push("customer_limit");
  return {
    allowed: reasons.length === 0,
    reasons,
    estimatedCostUsd: microsToDecimal(request.estimateMicros),
    month: { period: now.toISOString().slice(0, 7), ...month },
    run:
      run && request.runId
        ? {
            runId: request.runId,
            ...run,
            allowed: run.allowed && runReasons.length === 0,
            steps: limits?.steps ?? 0,
            maxSteps: limits?.maxSteps ?? null,
            startedAt: limits?.startedAt?.toISOString() ?? null,
            maxSeconds: limits?.maxSeconds ?? null,
            stopped: limits?.stop
              ? {
                  reason: limits.stop.reason,
                  stoppedAt: limits.stop.stoppedAt.toISOString(),
                }
              : null,
          }
        : null,
    customer:
      customer && request.customerId && inputs.customer
        ? {
            customerId: request.customerId,
            plan: inputs.customer.planSlug,
            ...customer,
          }
        : null,
  };
}
