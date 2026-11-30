"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { audited } from "@/db/audit";
import { createSession } from "@/db/auth";
import { findUsableResetLink, redeemResetLink } from "@/db/password-reset";
import type { AcceptFormState } from "@/lib/invitations";
import {
  INVALID_RESET_MESSAGE,
  parseNewPasswordForm,
} from "@/lib/password-reset";
import { hashPassword } from "@/lib/passwords";
import { SESSION_COOKIE } from "@/lib/sessions";

/**
 * Sets the new password and signs in. The link's token is the only
 * credential, so it's checked before the slow password hash, and again,
 * locked, in the transaction that uses it up.
 */
export async function resetPasswordAction(
  token: string,
  _previous: AcceptFormState | undefined,
  formData: FormData,
): Promise<AcceptFormState> {
  const parsed = parseNewPasswordForm(formData);
  if (!parsed.ok) return parsed.state;

  const account = await findUsableResetLink(db, token);
  if (!account) return { error: INVALID_RESET_MESSAGE };
  const passwordHash = await hashPassword(parsed.password);

  const actor = {
    userId: account.id,
    label: account.email,
    organizationId: account.organizationId,
  };
  const result = await audited(db, actor, async (tx) => {
    const used = await redeemResetLink(tx, { token, passwordHash });
    return {
      result: used,
      entry: used.ok
        ? {
            action: "account.password_reset" as const,
            target: used.user.email,
            details: { via: "reset link", signedOut: used.signedOut },
          }
        : null,
    };
  });
  if (!result.ok) return { error: INVALID_RESET_MESSAGE };

  const { token: session, expiresAt } = await createSession(db, result.user.id);
  (await cookies()).set(SESSION_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
  redirect("/overview");
}
