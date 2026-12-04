"use client";

import Link from "next/link";
import { useActionState } from "react";
import { PRICE_FORM_TIERS, PRICE_PROVIDERS } from "@/lib/price-form";
import {
  EMPTY_UNIT_PRICE_FORM,
  UNIT_LABELS,
  UNIT_PRICE_UNITS,
  type UnitPriceField,
  type UnitPriceFormState,
} from "@/lib/unit-price-form";
import { Field } from "./price-form";

type Action = (
  previous: UnitPriceFormState | undefined,
  formData: FormData,
) => Promise<UnitPriceFormState>;

const inputClass =
  "w-full rounded-md border border-foreground/20 bg-background px-3 py-2 " +
  "text-foreground outline-none focus:border-foreground/60 " +
  "aria-invalid:border-red-600 dark:aria-invalid:border-red-400";

function Select({
  name,
  label,
  options,
  state,
}: {
  name: UnitPriceField;
  label: string;
  options: readonly { value: string; label: string }[];
  state: UnitPriceFormState;
}) {
  const error = state.fieldErrors[name];
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={name}
        name={name}
        key={state.values[name]}
        defaultValue={state.values[name]}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${name}-error` : undefined}
        className={inputClass}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && (
        <p
          id={`${name}-error`}
          className="text-sm text-red-700 dark:text-red-400"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export function UnitPriceForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {
    values: EMPTY_UNIT_PRICE_FORM,
    fieldErrors: {},
  });

  return (
    <form
      action={formAction}
      className="flex max-w-2xl flex-col gap-6"
      noValidate
    >
      {state.formError && (
        <p
          role="alert"
          className="rounded-md border border-red-600/40 px-3 py-2 text-sm text-red-700 dark:text-red-400"
        >
          {state.formError}
        </p>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <Select
          name="provider"
          label="Provider"
          state={state}
          options={[
            { value: "", label: "Choose…" },
            ...PRICE_PROVIDERS.map((p) => ({ value: p, label: p })),
          ]}
        />
        <Field
          name="model"
          label="Model"
          hint="The model ID as the API takes it, e.g. dall-e-3."
          state={state}
          inputProps={{ autoComplete: "off", maxLength: 100 }}
        />
        <Select
          name="serviceTier"
          label="Tier"
          state={state}
          options={PRICE_FORM_TIERS.map((t) => ({ value: t, label: t }))}
        />
        <Select
          name="unit"
          label="Unit"
          state={state}
          options={UNIT_PRICE_UNITS.map((u) => ({
            value: u,
            label: UNIT_LABELS[u],
          }))}
        />
        <Field
          name="imageTier"
          label="Image tier (optional)"
          hint="Per-image prices only: the size or quality the rate is for, e.g. 1024x1024-hd. Usage must name the same tier."
          state={state}
          inputProps={{ autoComplete: "off", maxLength: 40 }}
        />
        <Field
          name="rateUsd"
          label="Rate (USD per unit)"
          state={state}
          inputProps={{ inputMode: "decimal", placeholder: "e.g. 0.04" }}
        />
        <Field
          name="effectiveFrom"
          label="Applies from (UTC)"
          hint="Read as UTC."
          state={state}
          inputProps={{ type: "datetime-local" }}
        />
      </div>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-medium">Provenance</legend>
        <Field
          name="sourceUrl"
          label="Source"
          hint="The provider's pricing page."
          state={state}
          inputProps={{ type: "url", placeholder: "https://…", maxLength: 500 }}
        />
        <Field
          name="checkedOn"
          label="Checked on"
          hint="The day you checked it there."
          state={state}
          inputProps={{ type: "date" }}
        />
      </fieldset>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60"
        >
          {pending ? "Saving…" : "Add unit price"}
        </button>
        <Link href="/prices" className="text-sm text-foreground/70 underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
