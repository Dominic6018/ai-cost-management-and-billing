"use client";

import { useActionState } from "react";
import type { PlanChangeState } from "@/lib/billing-plan-form";

type Action = (
  previous: PlanChangeState | undefined,
  formData: FormData,
) => Promise<PlanChangeState>;

/** A customer's plan from a month on: a plan, or none. */
export function CustomerPlanForm({
  action,
  customer,
  current,
  plans,
  months,
}: {
  action: Action;
  /** Who it's for, to label the fields. */
  customer: string;
  /** The slug of their plan this month, if any. */
  current: string | null;
  plans: Array<{ slug: string; name: string }>;
  /** "YYYY-MM", this month first. */
  months: string[];
}) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`plan-${customer}`} className="sr-only">
          Plan for {customer}
        </label>
        {/* Saving resets the form; the key makes it reset to the new plan. */}
        <select
          key={current ?? ""}
          id={`plan-${customer}`}
          name="plan"
          defaultValue={current ?? ""}
          className="input px-2 py-1 text-sm"
        >
          <option value="">No plan</option>
          {plans.map((plan) => (
            <option key={plan.slug} value={plan.slug}>
              {plan.name}
            </option>
          ))}
        </select>
        <label htmlFor={`from-${customer}`} className="text-xs text-secondary">
          from
        </label>
        <select
          id={`from-${customer}`}
          name="from"
          defaultValue={months[0]}
          className="input px-2 py-1 text-sm"
        >
          {months.map((month) => (
            <option key={month} value={month}>
              {month}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={pending}
          aria-label={`Change the plan for ${customer}`}
          className="btn btn-secondary px-2.5 py-1 text-sm"
        >
          {pending ? "Saving…" : "Change"}
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      ) : (
        state.message && (
          <p role="status" className="text-xs text-secondary">
            {state.message}
          </p>
        )
      )}
    </form>
  );
}
