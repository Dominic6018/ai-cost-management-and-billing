"use client";

import { useActionState } from "react";
import {
  EMPTY_MONEY_FORM,
  type MoneyFormState,
} from "@/lib/billing-ledger-form";
import { FormField as Field } from "../../form-field";

type Action = (
  previous: MoneyFormState | undefined,
  formData: FormData,
) => Promise<MoneyFormState>;

/**
 * Records money for a customer: an adjustment to their ledger, or prepaid
 * credit. `idempotencyKey` is new each time the page is shown, so sending
 * the same form twice records it once.
 */
export function MoneyForm({
  action,
  kind,
  idempotencyKey,
}: {
  action: Action;
  kind: "adjustment" | "credit";
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState(action, EMPTY_MONEY_FORM);
  const { values, fieldErrors, formError, message } = state;
  const credit = kind === "credit";
  const prefix = credit ? "credit" : "adjustment";

  return (
    <div className="flex flex-col gap-3">
      {message && (
        <p
          role="status"
          className="rounded-md border border-green-700/40 px-3 py-2 text-sm"
        >
          {message}
        </p>
      )}
      {formError && (
        <p
          role="alert"
          className="rounded-md border border-red-600/40 px-3 py-2 text-sm text-red-700 dark:text-red-400"
        >
          {formError}
        </p>
      )}
      <form
        key={JSON.stringify(values) + (message ?? "")}
        action={formAction}
        className="flex flex-wrap items-start gap-4"
        noValidate
      >
        <input
          type="hidden"
          name={credit ? "grantKey" : "entryKey"}
          value={idempotencyKey}
        />
        <Field
          id={`${prefix}-amount`}
          name="amount"
          label="Amount (USD)"
          hint={
            credit
              ? "What they've paid in advance, e.g. 100"
              : "Positive to charge them, negative to credit them, e.g. 250 or -25"
          }
          error={fieldErrors.amount}
          defaultValue={values.amount}
          inputMode="decimal"
          required
        />
        <Field
          id={`${prefix}-reason`}
          name="reason"
          label="Reason"
          hint={
            credit
              ? "Shown to the customer, e.g. Prepaid credit"
              : "Shown to the customer, e.g. Onboarding, November"
          }
          error={fieldErrors.reason}
          defaultValue={values.reason}
          required
        />
        {credit && (
          <Field
            id="credit-expires"
            name="expires"
            label="Usable until"
            hint="Optional: the last day it can be used (UTC)"
            error={fieldErrors.expires}
            defaultValue={values.expires}
            type="date"
          />
        )}
        <button
          type="submit"
          disabled={pending}
          className="mt-7 rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60"
        >
          {pending ? "Saving…" : credit ? "Grant credit" : "Record adjustment"}
        </button>
      </form>
    </div>
  );
}
