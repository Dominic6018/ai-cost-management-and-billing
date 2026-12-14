"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { ProjectFormState, ProjectFormValues } from "@/lib/projects";

type Action = (
  previous: ProjectFormState | undefined,
  formData: FormData,
) => Promise<ProjectFormState>;

interface ProjectFormProps {
  action: Action;
  initialValues?: ProjectFormState["values"];
  submitLabel: string;
}

const EMPTY = {
  name: "",
  slug: "",
  monthlyBudgetUsd: "",
  runBudgetUsd: "",
  runMaxSteps: "",
  runMaxSeconds: "",
};

const inputClass =
  "w-full input px-3 py-2 " +
  "text-foreground outline-none focus:border-accent " +
  "aria-invalid:border-danger-icon";

export function ProjectForm({
  action,
  initialValues = EMPTY,
  submitLabel,
}: ProjectFormProps) {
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

      <Field
        name="name"
        label="Name"
        state={state}
        inputProps={{ autoComplete: "off", required: true, maxLength: 100 }}
      />
      <Field
        name="slug"
        label="Slug"
        hint="Lowercase letters, numbers and hyphens. Must be unique."
        state={state}
        inputProps={{ autoComplete: "off", required: true, maxLength: 64 }}
      />
      <Field
        name="monthlyBudgetUsd"
        label="Monthly budget (USD)"
        hint="Leave empty for no budget."
        state={state}
        inputProps={{ inputMode: "decimal", placeholder: "e.g. 100.00" }}
      />
      <Field
        name="runBudgetUsd"
        label="Run budget (USD)"
        hint="The most one agent run (one runId) may spend, enforced by the budget check API. Leave empty for no limit."
        state={state}
        inputProps={{ inputMode: "decimal", placeholder: "e.g. 2.00" }}
      />
      <Field
        name="runMaxSteps"
        label="Steps per run"
        hint="The most reservations one run may make, retries included. A run that reaches it is stopped until an admin resumes it. Leave empty for no limit."
        state={state}
        inputProps={{ inputMode: "numeric", placeholder: "e.g. 50" }}
      />
      <Field
        name="runMaxSeconds"
        label="Seconds per run"
        hint="How long a run may keep reserving, from its first reservation. A run past it is stopped until an admin resumes it. Leave empty for no limit."
        state={state}
        inputProps={{ inputMode: "numeric", placeholder: "e.g. 900" }}
      />

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="btn btn-primary px-4 py-2 disabled:opacity-60"
        >
          {pending ? "Saving…" : submitLabel}
        </button>
        <Link href="/projects" className="text-sm text-secondary underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}

function Field({
  name,
  label,
  hint,
  state,
  inputProps,
}: {
  name: keyof ProjectFormValues;
  label: string;
  hint?: string;
  state: ProjectFormState;
  inputProps: React.InputHTMLAttributes<HTMLInputElement>;
}) {
  const error = state.fieldErrors[name];
  const describedBy = [hint && `${name}-hint`, error && `${name}-error`]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        // Re-mount with the submitted value after a failed save.
        key={state.values[name]}
        defaultValue={state.values[name]}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={inputClass}
        {...inputProps}
      />
      {hint && (
        <p id={`${name}-hint`} className="text-xs text-secondary">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
