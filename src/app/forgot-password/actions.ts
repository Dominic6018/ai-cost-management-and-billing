"use server";

import { headers } from "next/headers";
import { db } from "@/db";
import { createResetLink, findAccountByEmail } from "@/db/password-reset";
import { hitRateLimit } from "@/db/rate-limits";
import { sendEmail } from "@/lib/email";
import {
  EMAILED_RESET_TTL_MS,
  parseResetRequest,
  resetEmail,
  resetEmailConfig,
  resetUrl,
  SELF_SERVICE_LABEL,
  type ResetRequestState,
} from "@/lib/password-reset";
import { clientIp, RATE_LIMITS, rateLimitKey } from "@/lib/rate-limit";

/**
 * Emails a reset link to the account an address signs in, if there is
 * one. The answer is the same either way, so the form can't be used to
 * find out who has an account; requests are rate limited per address and
 * per client, so it can't flood an inbox either.
 */
export async function requestPasswordResetAction(
  _previous: ResetRequestState | undefined,
  formData: FormData,
): Promise<ResetRequestState> {
  const parsed = parseResetRequest(formData);
  if (!parsed.ok) return { error: parsed.error };
  const config = resetEmailConfig(process.env);
  if (!config) {
    return {
      error:
        "Password reset by email isn't set up here. Ask an admin of your organization for a reset link.",
    };
  }

  const request = await headers();
  const [byEmail, byIp] = await Promise.all([
    hitRateLimit(
      db,
      RATE_LIMITS.passwordResetEmail,
      rateLimitKey(RATE_LIMITS.passwordResetEmail, parsed.email),
    ),
    hitRateLimit(
      db,
      RATE_LIMITS.passwordResetIp,
      rateLimitKey(RATE_LIMITS.passwordResetIp, clientIp(request)),
    ),
  ]);
  // Over a limit, nothing is sent, but the answer doesn't change.
  if (byEmail.limited || byIp.limited) return { sent: true };

  const account = await findAccountByEmail(db, parsed.email);
  if (account) {
    const { token } = await createResetLink(db, {
      userId: account.id,
      createdBy: SELF_SERVICE_LABEL,
      ttlMs: EMAILED_RESET_TTL_MS,
    });
    const url = resetUrl(token, {
      host: request.get("x-forwarded-host") ?? request.get("host"),
      proto: request.get("x-forwarded-proto"),
    });
    try {
      await sendEmail({ ...config, to: [account.email] }, resetEmail(url));
    } catch (error) {
      // Logged for the operator; the answer can't say, or it would reveal
      // that the address has an account.
      console.error(
        "Password reset email failed:",
        error instanceof Error ? error.message : error,
      );
    }
  }
  return { sent: true };
}
