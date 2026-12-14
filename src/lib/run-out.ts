/**
 * When a monthly budget runs out at the current pace: the spend so far,
 * plus the average daily spend of the last 7 full UTC days (the same pace
 * as the month-end forecast), until it reaches the budget. Monthly budgets
 * start again each month, so a budget that lasts until the month ends
 * doesn't run out. Exact in micro-dollars.
 */

import { budgetStatus, budgetUtilization, toMicros } from "./budget";
import {
  FORECAST_PACE_DAYS,
  historyDays,
  MIN_HISTORY_DAYS,
  monthEnd,
} from "./forecast";

const DAY_MS = 24 * 60 * 60 * 1000;

export type RunOut =
  /** No budget to run out of. */
  | { state: "none" }
  /** Already at or over it, by the dashboard's rule for "over". */
  | { state: "over" }
  /** Fewer than 7 full days of usage: no pace to go by. */
  | { state: "not_enough_data"; historyDays: number }
  /** At this pace it lasts the month; `lastDay` is the month's last day. */
  | { state: "lasts"; lastDay: Date }
  /** At this pace it runs out at `at`, on the UTC day `day`. */
  | { state: "runs_out"; at: Date; day: string };

export function budgetRunOut(
  input: {
    monthSpentUsd: string;
    /** USD as a decimal string, or null without a budget. */
    budgetUsd: string | null;
    /** Spend over the last 7 full UTC days. */
    paceUsd: string;
    earliestUsageAt: Date | null;
  },
  now: Date,
): RunOut {
  if (input.budgetUsd === null) return { state: "none" };
  const utilization = budgetUtilization(input.monthSpentUsd, input.budgetUsd);
  if (budgetStatus(utilization) === "over") return { state: "over" };
  const history = historyDays(input.earliestUsageAt, now);
  if (history < MIN_HISTORY_DAYS) {
    return { state: "not_enough_data", historyDays: history };
  }
  const end = monthEnd(now);
  const lasts: RunOut = {
    state: "lasts",
    lastDay: new Date(end.getTime() - DAY_MS),
  };
  const pace = toMicros(input.paceUsd);
  if (pace <= 0n) return lasts;
  const left = toMicros(input.budgetUsd) - toMicros(input.monthSpentUsd);
  // Time to spend what's left at `pace` per 7 days, rounded up to the
  // millisecond: it can't run out before the money does.
  const windowMs = BigInt(FORECAST_PACE_DAYS * DAY_MS);
  const ms = (left * windowMs + pace - 1n) / pace;
  const at = now.getTime() + Number(ms);
  if (at >= end.getTime()) return lasts;
  const runsOut = new Date(at);
  return {
    state: "runs_out",
    at: runsOut,
    day: runsOut.toISOString().slice(0, 10),
  };
}

const shortDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

/**
 * The run-out in words, naming the budget: "Monthly budget runs out
 * around Dec 22 at the 7-day pace". `budget` is how the budget is called,
 * e.g. "Monthly budget" or "Usage limit (pro)".
 */
export function describeRunOut(runOut: RunOut, budget: string): string {
  switch (runOut.state) {
    case "none":
      return "No budget";
    case "over":
      return `${budget} reached`;
    case "not_enough_data":
      return `${budget}: not enough data yet (${runOut.historyDays} of ${MIN_HISTORY_DAYS} days of usage)`;
    case "lasts":
      return `${budget} lasts the month at the 7-day pace`;
    case "runs_out":
      return `${budget} runs out around ${shortDay.format(runOut.at)} at the 7-day pace`;
  }
}
