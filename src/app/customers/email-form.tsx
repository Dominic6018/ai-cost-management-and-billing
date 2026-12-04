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
          className="w-56 input px-2 py-1 text-sm aria-[invalid=true]:border-danger-icon"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label={`Save the invoice email for ${customer}`}
          className="btn btn-secondary px-2.5 py-1 text-sm"
        >
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      ) : (
        state.saved && (
          <p role="status" className="text-xs text-secondary">
            Saved
          </p>
        )
      )}
    </form>
  );
}
