"use client";

import { useActionState } from "react";
import type { MonthEndState, ResultTone } from "@/lib/month-end";

type Action = (
  previous: MonthEndState | undefined,
  formData: FormData,
) => Promise<MonthEndState>;

const TONE: Record<ResultTone, string> = {
  done: "text-accent-strong ",
  warning: "text-warning ",
  unchanged: "text-secondary",
};

/**
 * One month-end step: a button, optionally a month to choose, and what the
 * run did for each customer.
 */
export function RunForm({
  action,
  button,
  months,
}: {
  action: Action;
  button: string;
  /** "YYYY-MM" choices, latest first; omitted for steps without a month. */
  months?: string[];
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <div className="flex flex-col gap-3">
      <form action={formAction} className="flex flex-wrap items-end gap-3">
        {months && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="month" className="text-sm font-medium">
              Month
            </label>
            <select
              id="month"
              name="month"
              defaultValue={months[0]}
              className="input px-3 py-2"
            >
              {months.map((month) => (
                <option key={month} value={month}>
                  {month}
                </option>
              ))}
            </select>
          </div>
        )}
        <button
          type="submit"
          disabled={pending}
          className="btn btn-primary px-4 py-2 disabled:opacity-60"
        >
          {pending ? "Working…" : button}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="banner-danger px-3 py-2 text-sm">
          {state.error}
        </p>
      )}
      {state.summary && (
        <div role="status" className="flex flex-col gap-2">
          <p className="text-sm font-medium">{state.summary}</p>
          {state.rows && state.rows.length > 0 && (
            <ul className="flex flex-col divide-y divide-line card text-sm">
              {state.rows.map((row) => (
                <li
                  key={row.customer}
                  className="flex flex-wrap justify-between gap-2 px-4 py-2"
                >
                  <span>{row.customer}</span>
                  <span className={TONE[row.tone]}>{row.detail}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
