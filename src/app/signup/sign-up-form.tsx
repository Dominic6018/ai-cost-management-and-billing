"use client";

import { useActionState } from "react";
import type { SignUpFormState } from "@/lib/sign-up";

// Spelled out here: the module it mirrors is server code.
const EMPTY_FORM: SignUpFormState = {
  step: "details",
  email: "",
  organizationName: "",
};

type Action = (
  previous: SignUpFormState | undefined,
  formData: FormData,
) => Promise<SignUpFormState>;

const inputClass =
  "w-full input px-3 py-2 text-foreground outline-none focus:border-accent";

function Field({
  id,
  label,
  hint,
  ...input
}: {
  id: string;
  label: string;
  hint?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        name={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={inputClass}
        {...input}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-secondary">
          {hint}
        </p>
      )}
    </div>
  );
}

/** Step one asks for the account; step two for the code that was emailed. */
export function SignUpForm({
  action,
  minLength,
}: {
  action: Action;
  minLength: number;
}) {
  const [state, formAction, pending] = useActionState(action, EMPTY_FORM);

  const messages = (
    <>
      {state.error && (
        <p role="alert" className="banner-danger px-3 py-2 text-sm">
          {state.error}
        </p>
      )}
      {state.notice && !state.error && (
        <p role="status" className="banner-success px-3 py-2 text-sm">
          {state.notice}
        </p>
      )}
    </>
  );

  if (state.step === "verify") {
    return (
      <form
        action={formAction}
        className="flex flex-col gap-5"
        data-step="verify"
      >
        <input type="hidden" name="email" value={state.email} />
        {messages}
        <p className="text-sm text-secondary">
          Enter the code we emailed to{" "}
          <span className="font-medium text-foreground">{state.email}</span>. It
          works for 15 minutes. Check your spam folder if it doesn&apos;t
          arrive.
        </p>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="code" className="text-sm font-medium">
            Verification code
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 \-]*"
            maxLength={9}
            placeholder="123456"
            required
            autoFocus
            className={`${inputClass} text-center font-mono text-2xl tracking-[0.5em]`}
          />
        </div>
        <button
          type="submit"
          name="intent"
          value="verify"
          disabled={pending}
          className="btn btn-primary px-4 py-2 disabled:opacity-60"
        >
          {pending ? "Checking…" : "Verify and create account"}
        </button>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <button
            type="submit"
            name="intent"
            value="resend"
            formNoValidate
            disabled={pending}
            className="text-secondary underline hover:text-foreground"
          >
            Send a new code
          </button>
          <button
            type="submit"
            name="intent"
            value="restart"
            formNoValidate
            disabled={pending}
            className="text-secondary underline hover:text-foreground"
          >
            Use a different email
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      action={formAction}
      className="flex flex-col gap-5"
      data-step="details"
    >
      <input type="hidden" name="intent" value="start" />
      {messages}
      <Field
        id="email"
        label="Work email"
        type="email"
        autoComplete="email"
        required
        key={`email-${state.email}`}
        defaultValue={state.email}
      />
      <Field
        id="organizationName"
        label="Company or team name"
        hint="Optional. You can invite teammates once you're in."
        autoComplete="organization"
        maxLength={100}
        key={`org-${state.organizationName}`}
        defaultValue={state.organizationName}
      />
      <Field
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        required
        minLength={minLength}
        hint={`At least ${minLength} characters.`}
      />
      <Field
        id="confirmPassword"
        label="Password again"
        type="password"
        autoComplete="new-password"
        required
      />
      <button
        type="submit"
        disabled={pending}
        className="btn btn-primary px-4 py-2 disabled:opacity-60"
      >
        {pending ? "Sending your code…" : "Continue"}
      </button>
    </form>
  );
}
