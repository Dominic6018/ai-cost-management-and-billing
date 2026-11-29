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
      <p role="status" className="text-xs text-foreground/60">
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
          className="w-40 rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label={label}
          className="rounded-md border border-foreground/20 px-2 py-1 text-sm disabled:opacity-60"
        >
          {pending ? "…" : button}
        </button>
      </div>
      {state.error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          {state.error}
        </p>
      )}
    </form>
  );
}
