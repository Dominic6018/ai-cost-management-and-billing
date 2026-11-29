"use client";

import { useActionState } from "react";
import type { CustomerEmailState } from "@/lib/billing-customer-form";

type Action = (
  previous: CustomerEmailState | undefined,
  formData: FormData,
) => Promise<CustomerEmailState>;

/** One customer's invoice email, changed in place. */
export function CustomerEmailForm({
  action,
  customer,
  email,
}: {
  action: Action;
  /** Who it's for, to label the field. */
  customer: string;
  email: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, {
    value: email ?? "",
  });
  const id = `email-${customer}`;

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="sr-only">
          Invoice email for {customer}
        </label>
        <input
          id={id}
          name="email"
          type="email"
          defaultValue={state.value}
          placeholder="billing@example.com"
          aria-invalid={state.error ? true : undefined}
          className="w-56 rounded-md border border-foreground/20 bg-background px-2 py-1 text-sm aria-[invalid=true]:border-red-600"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label={`Save the invoice email for ${customer}`}
          className="rounded-md border border-foreground/20 px-2 py-1 text-sm disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          {state.error}
        </p>
      ) : (
        state.saved && (
          <p role="status" className="text-xs text-foreground/60">
            Saved
          </p>
        )
      )}
    </form>
  );
}
