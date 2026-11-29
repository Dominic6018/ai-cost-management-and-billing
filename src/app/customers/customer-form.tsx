"use client";

import { useActionState } from "react";
import {
  EMPTY_CUSTOMER_FORM,
  type CustomerFormState,
} from "@/lib/billing-customer-form";

type Action = (
  previous: CustomerFormState | undefined,
  formData: FormData,
) => Promise<CustomerFormState>;

const input =
  "rounded-md border border-foreground/20 bg-background px-3 py-2 aria-[invalid=true]:border-red-600";

function Field({
  id,
  label,
  hint,
  error,
  ...props
}: {
  id: string;
  label: string;
  hint: string;
  error?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex min-w-52 flex-1 flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint`}
        className={input}
        {...props}
      />
      <p
        id={`${id}-hint`}
        className={
          error
            ? "text-xs text-red-700 dark:text-red-400"
            : "text-xs text-foreground/60"
        }
      >
        {error ?? hint}
      </p>
    </div>
  );
}

/** Adds a billing customer: their ID, name and, optionally, email. */
export function CustomerForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(
    action,
    EMPTY_CUSTOMER_FORM,
  );
  const { values, fieldErrors, added } = state;

  return (
    <section
      aria-labelledby="add-customer-heading"
      className="flex flex-col gap-4 rounded-lg border border-foreground/10 p-5"
    >
      <h2 id="add-customer-heading" className="text-lg font-semibold">
        Add a customer
      </h2>
      {added && (
        <p
          role="status"
          className="rounded-md border border-green-700/40 px-3 py-2 text-sm"
        >
          {`Added ${added.name} (${added.externalId}).`}
        </p>
      )}
      {/* The key resets the inputs to the returned values after each try. */}
      <form
        key={JSON.stringify(values) + (added?.externalId ?? "")}
        action={formAction}
        className="flex flex-wrap items-start gap-4"
        noValidate
      >
        <Field
          id="externalId"
          label="Customer ID"
          hint="The customerId your app sends with their usage, e.g. cus_42"
          error={fieldErrors.externalId}
          defaultValue={values.externalId}
          required
        />
        <Field
          id="name"
          label="Name"
          hint="As it appears on their invoices"
          error={fieldErrors.name}
          defaultValue={values.name}
          required
        />
        <Field
          id="email"
          label="Invoice email"
          hint="Optional; Stripe needs it to invoice them"
          error={fieldErrors.email}
          defaultValue={values.email}
          type="email"
        />
        <button
          type="submit"
          disabled={pending}
          className="mt-7 rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60"
        >
          {pending ? "Adding…" : "Add customer"}
        </button>
      </form>
    </section>
  );
}
