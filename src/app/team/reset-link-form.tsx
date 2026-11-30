"use client";

import { useActionState } from "react";
import type { AdminResetState } from "@/lib/password-reset";

type Action = (
  previous: AdminResetState | undefined,
  formData: FormData,
) => Promise<AdminResetState>;

const utcDateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** One account's "make a reset link" button, and the link, shown once. */
export function ResetLinkForm({
  action,
  email,
}: {
  action: Action;
  email: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const { created } = state;

  return (
    <div className="flex flex-col gap-2">
      <form action={formAction}>
        <button
          type="submit"
          disabled={pending}
          aria-label={`Make a password reset link for ${email}`}
          className="rounded-md border border-foreground/20 px-3 py-1 disabled:opacity-60"
        >
          {pending ? "Making…" : created ? "New link" : "Reset link"}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400">
          {state.error}
        </p>
      )}
      {created && (
        <div
          role="status"
          data-status="reset_link_created"
          className="flex max-w-xs flex-col gap-1.5"
        >
          <p className="text-xs">
            {`Send this to ${created.email} yourself. It sets a new password once, until ${utcDateTime.format(new Date(created.expiresAt))} UTC, and can't be shown again.`}
          </p>
          <label htmlFor={`reset-link-${created.email}`} className="sr-only">
            Password reset link for {created.email}
          </label>
          <input
            id={`reset-link-${created.email}`}
            readOnly
            value={created.url}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full rounded-md border border-foreground/20 bg-background px-2 py-1 font-mono text-xs"
          />
        </div>
      )}
    </div>
  );
}
