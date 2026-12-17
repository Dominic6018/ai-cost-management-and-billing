"use client";

import { useActionState } from "react";
import type { BreakerField, BreakerFormState } from "@/lib/breaker-form";

type Action = (
  previous: BreakerFormState | undefined,
  formData: FormData,
) => Promise<BreakerFormState>;

const inputClass =
  "w-full input px-3 py-2 text-foreground outline-none focus:border-accent " +
  "aria-invalid:border-danger-icon";

const MODES = [
  { value: "off", label: "Off" },
  {
    value: "monitor",
    label: "Monitor: record trips, refuse nothing",
  },
  { value: "enforce", label: "Enforce: refuse reservations while open" },
];

/** A project's spend circuit breaker settings. */
export function BreakerForm({
  action,
  initialValues,
}: {
  action: Action;
  initialValues: BreakerFormState["values"];
}) {
  const [state, formAction, pending] = useActionState(action, {
    values: initialValues,
    fieldErrors: {},
  });

  return (
    <form
      action={formAction}
      className="flex max-w-lg flex-col gap-5"
      noValidate
    >
      {state.formError && (
        <p role="alert" className="banner-danger px-3 py-2 text-sm">
          {state.formError}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-sm text-secondary">
          Saved.
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="breakerMode" className="text-sm font-medium">
          Mode
        </label>
        <select
          id="breakerMode"
          name="breakerMode"
          key={state.values.breakerMode}
          defaultValue={state.values.breakerMode}
          aria-invalid={state.fieldErrors.breakerMode ? true : undefined}
          aria-describedby={
            state.fieldErrors.breakerMode ? "breakerMode-error" : undefined
          }
          className={inputClass}
        >
          {MODES.map((mode) => (
            <option key={mode.value} value={mode.value}>
              {mode.label}
            </option>
          ))}
        </select>
        {state.fieldErrors.breakerMode && (
          <p id="breakerMode-error" className="text-sm text-danger">
            {state.fieldErrors.breakerMode}
          </p>
        )}
      </div>
      <Field
        name="breakerWindowSeconds"
        label="Window (seconds)"
        hint="The rolling window the limits below apply to."
        state={state}
      />
      <Field
        name="breakerMaxWindowSpendUsd"
        label="Spend in the window (USD)"
        hint="Recorded spend plus holds, per run, customer or project. Leave empty for no limit."
        state={state}
        decimal
      />
      <Field
        name="breakerMaxWindowRequests"
        label="Reservations in the window"
        hint="Leave empty for no limit."
        state={state}
      />
      <Field
        name="breakerMaxStepUsd"
        label="Largest step (USD)"
        hint="The most one reservation may hold. Leave empty for no limit."
        state={state}
        decimal
      />
      <fieldset className="flex flex-col gap-5">
        <legend className="mb-1 text-sm font-medium">Across runs</legend>
        <p className="-mt-3 text-xs text-secondary">
          The limits above apply to each run, or to a customer or the project
          when a step names no run. These also apply to all of a customer&apos;s
          runs together, and to the whole project, so a caller can&apos;t get
          around them by starting a new run for every step. Leave them empty for
          none.
        </p>
        <Field
          name="breakerCustomerMaxWindowSpendUsd"
          label="Spend in the window, per customer (USD)"
          hint="Recorded spend plus holds of one customer, across their runs."
          state={state}
          decimal
        />
        <Field
          name="breakerCustomerMaxWindowRequests"
          label="Reservations in the window, per customer"
          hint="Across all of one customer's runs."
          state={state}
        />
        <Field
          name="breakerProjectMaxWindowSpendUsd"
          label="Spend in the window, whole project (USD)"
          hint="Recorded spend plus holds across the project."
          state={state}
          decimal
        />
        <Field
          name="breakerProjectMaxWindowRequests"
          label="Reservations in the window, whole project"
          hint="Across every run and customer of the project."
          state={state}
        />
      </fieldset>
      <Field
        name="breakerCooldownSeconds"
        label="Cooldown (seconds)"
        hint="How long it stays open before letting one probe through."
        state={state}
      />
      <div>
        <button
          type="submit"
          disabled={pending}
          className="btn btn-primary px-4 py-2 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save circuit breaker"}
        </button>
      </div>
    </form>
  );
}

function Field({
  name,
  label,
  hint,
  state,
  decimal = false,
}: {
  name: BreakerField;
  label: string;
  hint: string;
  state: BreakerFormState;
  decimal?: boolean;
}) {
  const error = state.fieldErrors[name];
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        key={state.values[name]}
        defaultValue={state.values[name]}
        inputMode={decimal ? "decimal" : "numeric"}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={`${name}-hint${error ? ` ${name}-error` : ""}`}
        className={inputClass}
      />
      <p id={`${name}-hint`} className="text-xs text-secondary">
        {hint}
      </p>
      {error && (
        <p id={`${name}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
