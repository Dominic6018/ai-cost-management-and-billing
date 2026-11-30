"use client";

import { useActionState } from "react";
import type { ResetRequestState } from "@/lib/password-reset";

type Action = (
  previous: ResetRequestState | undefined,
  formData: FormData,
) => Promise<ResetRequestState>;

export function ResetRequestForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});

  if (state.sent) {
    return (
      <p role="status" className="text-sm" data-status="sent">
        If that email has an account, we&apos;ve sent it a link to set a new
        password. It works once, for the next hour. Check your spam folder if it
        doesn&apos;t arrive in a few minutes.
      </p>
    );
  }
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="email" className="text-sm font-medium">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          className="w-full rounded-md border border-foreground/20 bg-background px-3 py-2 text-foreground outline-none focus:border-foreground/60"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-foreground px-4 py-2 font-medium text-background disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send reset link"}
      </button>
    </form>
  );
}
