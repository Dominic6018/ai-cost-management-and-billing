/**
 * The month-end page: which months can be charged, and what each run
 * reports back. Results are plain text, one row per customer.
 */

import { parseBillingMonth } from "./billing";

/** Finished UTC months, latest first, as "YYYY-MM": last month leads. */
export function finishedMonths(now: Date, count = 3): string[] {
  const months: string[] = [];
  for (let i = 1; i <= count; i++) {
    const first = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1),
    );
    months.push(first.toISOString().slice(0, 7));
  }
  return months;
}

/** The month a charge is for: one of the finished months offered. */
export function parseChargeMonth(
  value: unknown,
  now: Date,
): { ok: true; month: string } | { ok: false; error: string } {
  const text = typeof value === "string" ? value.trim() : "";
  if (!finishedMonths(now).includes(text)) {
    return { ok: false, error: "Choose one of the finished months" };
  }
  const month = parseBillingMonth(text);
  return month.ok
    ? { ok: true, month: month.value }
    : { ok: false, error: month.error };
}

export type ResultTone = "done" | "warning" | "unchanged";

export interface MonthEndRow {
  /** "Name (customer ID)". */
  customer: string;
  detail: string;
  tone: ResultTone;
}

/** What one of the month-end actions shows after it runs. */
export interface MonthEndState {
  error?: string;
  summary?: string;
  rows?: MonthEndRow[];
}
