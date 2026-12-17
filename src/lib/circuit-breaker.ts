/**
 * Spend circuit breaker: stops a run, customer or project whose spending
 * suddenly runs away, before its budgets are gone. A budget caps a month;
 * this caps a rate. Decided under the project's lock on every
 * reservation, so its state is the same for every instance.
 *
 *   closed ──trip──▶ open ──cooldown──▶ half_open ──probe ok──▶ closed
 *                     ▲                     │
 *                     └──────trip───────────┘
 *
 * Money is compared exactly, in micro-dollars.
 */

export const BREAKER_MODES = ["off", "monitor", "enforce"] as const;
export type BreakerMode = (typeof BREAKER_MODES)[number];

export const BREAKER_STATES = ["closed", "open", "half_open"] as const;
export type BreakerState = (typeof BREAKER_STATES)[number];

export const BREAKER_SCOPES = ["project", "customer", "run"] as const;
export type BreakerScope = (typeof BREAKER_SCOPES)[number];

export const TRIP_REASONS = [
  "window_spend",
  "window_requests",
  "step_cost",
] as const;
export type TripReason = (typeof TRIP_REASONS)[number];

/** A project's breaker settings. A null limit is never tripped. */
export interface BreakerPolicy {
  mode: BreakerMode;
  windowSeconds: number;
  /** Spend plus holds in the window, per scope. */
  maxWindowSpendMicros: bigint | null;
  /** Reservations in the window, per scope. */
  maxWindowRequests: number | null;
  /** The largest estimate one step may hold. */
  maxStepMicros: bigint | null;
  cooldownSeconds: number;
  /**
   * Window limits across all of one customer's runs, and across the whole
   * project, checked on top of the request's own scope. Null limits are
   * never tripped, so without them only the narrowest scope is checked.
   */
  wider?: Record<"customer" | "project", WindowLimits>;
}

/** Limits on a scope's spend and reservations in the window. */
export interface WindowLimits {
  maxWindowSpendMicros: bigint | null;
  maxWindowRequests: number | null;
}

export const DEFAULT_WINDOW_SECONDS = 300;
export const DEFAULT_COOLDOWN_SECONDS = 600;

/** Which scope a request is judged in: the narrowest it names. */
export function breakerScope(request: {
  runId?: string;
  customerId?: string;
}): { scope: BreakerScope; key: string } {
  if (request.runId !== undefined) return { scope: "run", key: request.runId };
  if (request.customerId !== undefined) {
    return { scope: "customer", key: request.customerId };
  }
  return { scope: "project", key: "" };
}

/** The lower of two limits, where null is no limit. */
function lower<T extends bigint | number>(a: T | null, b: T | null): T | null {
  if (a === null) return b;
  if (b === null) return a;
  return a < b ? a : b;
}

/**
 * Every scope a request is judged in, narrowest first, each with the
 * limits that apply there. The narrowest gets the project's breaker
 * limits, as it always has, plus its own wider limit when it is the
 * customer or the project. The customer (when named) and the project are
 * checked too, on their own limits only, so a caller can't escape them by
 * naming a new run for every step. A wider scope without limits is left
 * out, which keeps a project without them exactly as it was.
 */
export function breakerChecks(
  policy: BreakerPolicy,
  request: { runId?: string; customerId?: string },
): { scope: BreakerScope; key: string; policy: BreakerPolicy }[] {
  const narrowest = breakerScope(request);
  const own = (scope: BreakerScope) =>
    scope === "run" ? null : (policy.wider?.[scope] ?? null);
  const first = own(narrowest.scope);
  const checks = [
    {
      ...narrowest,
      policy: {
        ...policy,
        maxWindowSpendMicros: lower(
          policy.maxWindowSpendMicros,
          first?.maxWindowSpendMicros ?? null,
        ),
        maxWindowRequests: lower(
          policy.maxWindowRequests,
          first?.maxWindowRequests ?? null,
        ),
      },
    },
  ];
  const wider: { scope: BreakerScope; key: string }[] = [];
  if (narrowest.scope === "run" && request.customerId !== undefined) {
    wider.push({ scope: "customer", key: request.customerId });
  }
  if (narrowest.scope !== "project") wider.push({ scope: "project", key: "" });
  for (const target of wider) {
    const limits = own(target.scope);
    if (
      !limits ||
      (limits.maxWindowSpendMicros === null &&
        limits.maxWindowRequests === null)
    ) {
      continue;
    }
    checks.push({
      ...target,
      policy: { ...policy, ...limits, maxStepMicros: null },
    });
  }
  return checks;
}

/** The scope's breaker as stored; absent until it first trips. */
export interface BreakerRow {
  state: BreakerState;
  retryAt: Date | null;
  halfOpenAt: Date | null;
}

/** The scope's activity in the window, before this request. */
export interface WindowActivity {
  spendMicros: bigint;
  requests: number;
  /** Probes (holds made since half-open) that still count; 0 otherwise. */
  probesInFlight: number;
  /** Probes made since half-open, finished or not. */
  probesMade: number;
}

/** What the limits say about one more step of `estimateMicros`. */
export function tripReasons(
  policy: BreakerPolicy,
  activity: WindowActivity,
  estimateMicros: bigint,
): TripReason[] {
  const reasons: TripReason[] = [];
  if (policy.maxStepMicros !== null && estimateMicros > policy.maxStepMicros) {
    reasons.push("step_cost");
  }
  if (
    policy.maxWindowSpendMicros !== null &&
    activity.spendMicros + estimateMicros > policy.maxWindowSpendMicros
  ) {
    reasons.push("window_spend");
  }
  if (
    policy.maxWindowRequests !== null &&
    activity.requests + 1 > policy.maxWindowRequests
  ) {
    reasons.push("window_requests");
  }
  return reasons;
}

export type BreakerTransition =
  "opened" | "half_opened" | "closed" | "reopened" | null;

export interface BreakerDecision {
  /** Whether the breaker refuses this step (only in enforce mode). */
  refuse: boolean;
  /** "circuit_open", or "circuit_probing" while a probe is out. */
  refusal: "circuit_open" | "circuit_probing" | null;
  /** The state after this request. */
  state: BreakerState;
  /** What changed, to store and audit; null when nothing did. */
  transition: BreakerTransition;
  /** Why it tripped, when it did. */
  reasons: TripReason[];
  /** When an open breaker lets a probe through. */
  retryAt: Date | null;
  halfOpenAt: Date | null;
}

/**
 * The breaker's answer to one step, and the state it leaves behind.
 *
 * - **Closed:** a step that would pass a limit trips it open.
 * - **Open:** every step is refused until `retryAt`; then it's half-open.
 * - **Half-open:** one probe at a time is let through, held to the same
 *   limits, so a probe can't spend more than they allow. Once a probe has
 *   finished and the next step is within the limits, it closes; a step
 *   over a limit opens it again for another cooldown.
 *
 * In monitor mode the state changes exactly as in enforce mode, so false
 * positives can be seen, but nothing is refused.
 */
export function decideBreaker(
  policy: BreakerPolicy,
  row: BreakerRow | null,
  activity: WindowActivity,
  estimateMicros: bigint,
  now: Date,
): BreakerDecision {
  const enforce = policy.mode === "enforce";
  const cooldownEnds = new Date(now.getTime() + policy.cooldownSeconds * 1000);
  const tripped = tripReasons(policy, activity, estimateMicros);
  let state: BreakerState = row?.state ?? "closed";
  let halfOpenAt = row?.halfOpenAt ?? null;
  let transition: BreakerTransition = null;

  const open = (next: "opened" | "reopened"): BreakerDecision => ({
    refuse: enforce,
    refusal: "circuit_open",
    state: "open",
    transition: next,
    reasons: tripped,
    retryAt: cooldownEnds,
    halfOpenAt: null,
  });

  if (state === "open") {
    if (row?.retryAt && now < row.retryAt) {
      return {
        refuse: enforce,
        refusal: "circuit_open",
        state,
        transition: null,
        reasons: [],
        retryAt: row.retryAt,
        halfOpenAt: null,
      };
    }
    state = "half_open";
    halfOpenAt = now;
    transition = "half_opened";
  }

  if (state === "half_open") {
    // A fresh half-open has had no probes, whatever was counted before.
    const probes =
      transition === "half_opened"
        ? { inFlight: 0, made: 0 }
        : { inFlight: activity.probesInFlight, made: activity.probesMade };
    if (tripped.length > 0) return open("reopened");
    if (probes.inFlight > 0) {
      return {
        refuse: enforce,
        refusal: "circuit_probing",
        state,
        transition,
        reasons: [],
        retryAt: null,
        halfOpenAt,
      };
    }
    if (probes.made === 0) {
      // This step is the probe.
      return {
        refuse: false,
        refusal: null,
        state,
        transition,
        reasons: [],
        retryAt: null,
        halfOpenAt,
      };
    }
    // A probe finished and this step is within the limits: recovered.
    return {
      refuse: false,
      refusal: null,
      state: "closed",
      transition: "closed",
      reasons: [],
      retryAt: null,
      halfOpenAt: null,
    };
  }

  if (tripped.length > 0) return open("opened");
  return {
    refuse: false,
    refusal: null,
    state: "closed",
    transition: null,
    reasons: [],
    retryAt: null,
    halfOpenAt: null,
  };
}
