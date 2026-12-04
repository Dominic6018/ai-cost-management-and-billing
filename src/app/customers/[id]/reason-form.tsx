"use client";

import { useActionState } from "react";
import type { ReasonFormState } from "@/lib/billing-ledger-form";

type Action = (
  previous: ReasonFormState | undefined,
  formData: FormData,
) => Promise<ReasonFormState>;

/** A reversal or refund, which needs a reason: one row's action. */
export function ReasonForm({
  action,
  label,
  button,
  placeholder,
}: {
  action: Action;
  /** What the button does, for screen readers, e.g. 'Reverse "Setup"'. */
  label: string;
  button: string;
  placeholder: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  if (state.message) {
    return (
      <p role="status" className="text-xs text-secondary">
        {state.message}
      </p>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <input
          name="reason"
          aria-label={`Reason: ${label}`}
          placeholder={placeholder}
          className="w-40 input px-2 py-1 text-sm"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label={label}
          className="btn btn-secondary px-2.5 py-1 text-sm"
        >
          {pending ? "…" : button}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
