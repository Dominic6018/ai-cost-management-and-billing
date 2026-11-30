"use client";

import { useActionState } from "react";
import { EMPTY_PLAN_FORM, type PlanFormState } from "@/lib/billing-plan-form";
import { FormField as Field } from "../form-field";

type Action = (
  previous: PlanFormState | undefined,
  formData: FormData,
) => Promise<PlanFormState>;

/** Adds a plan: a monthly fee, the usage it includes, and its usage price. */
export function PlanForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, EMPTY_PLAN_FORM);
  const { values, fieldErrors, added } = state;

  return (
    <section
      aria-labelledby="add-plan-heading"
      className="flex flex-col gap-4 rounded-lg border border-foreground/10 p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="add-plan-heading" className="text-lg font-semibold">
          Add a plan
        </h2>
        <p className="text-sm text-foreground/60">
          Plans can&apos;t be changed once added, so customers&apos; past months
          always match what they were billed. To change terms, add a new plan
          and move customers to it.
        </p>
      </div>
      {added && (
        <p
          role="status"
          className="rounded-md border border-green-700/40 px-3 py-2 text-sm"
        >
          {`Added the ${added.name} plan (${added.slug}).`}
        </p>
      )}
      <form
        key={JSON.stringify(values) + (added?.slug ?? "")}
        action={formAction}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        noValidate
      >
        <Field
          id="name"
          label="Name"
          hint="As customers see it, e.g. Pro"
          error={fieldErrors.name}
          defaultValue={values.name}
          required
        />
        <Field
          id="slug"
          label="Slug"
          hint="A short ID: lowercase words joined by hyphens, e.g. pro"
          error={fieldErrors.slug}
          defaultValue={values.slug}
          required
        />
        <Field
          id="fee"
          label="Monthly fee (USD)"
          hint="Charged each month on the plan, e.g. 49"
          error={fieldErrors.fee}
          defaultValue={values.fee}
          inputMode="decimal"
          required
        />
        <Field
          id="included"
          label="Included usage (USD)"
          hint="Covered by the fee, at the usage price: at × 1.5, $30 covers $20 of your AI cost; 0 for none"
          error={fieldErrors.included}
          defaultValue={values.included}
          inputMode="decimal"
          required
        />
        <Field
          id="multiplier"
          label="Usage price"
          hint="A multiple of the AI API cost: 1.25 is cost plus 25%"
          error={fieldErrors.multiplier}
          defaultValue={values.multiplier}
          inputMode="decimal"
          required
        />
        <Field
          id="usageLimit"
          label="Monthly usage limit (USD)"
          hint="Optional: the most AI API cost a customer may use a month"
          error={fieldErrors.usageLimit}
          defaultValue={values.usageLimit}
          inputMode="decimal"
        />
        <div>
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60"
          >
            {pending ? "Adding…" : "Add plan"}
          </button>
        </div>
      </form>
    </section>
  );
}
