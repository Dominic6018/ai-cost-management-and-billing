/**
 * Setting a new password by link: emailed to an account's owner when they
 * ask on the sign-in page, or made by an admin on the accounts page to
 * send them. Each link works once.
 */

import { z } from "zod";
import { isSmtpUrl } from "./budget-notifications";
import type { EmailConfig, EmailContent } from "./email";
import { parseAcceptForm } from "./invitations";
import {
  absoluteUrl,
  generateLinkToken,
  hashLinkToken,
  isWellFormedLinkToken,
} from "./links";
import { PRODUCT_NAME } from "./product";

/** An emailed link, in an inbox someone else might read, lasts an hour. */
export const EMAILED_RESET_TTL_MS = 60 * 60 * 1000;
/** A link an admin passes on lasts a day, to reach its owner. */
export const ADMIN_RESET_TTL_MS = 24 * 60 * 60 * 1000;

/** Who made a link the owner asked for themselves. */
export const SELF_SERVICE_LABEL = "self-service";

export const generateResetToken = generateLinkToken;
export const hashResetToken = hashLinkToken;
export const isWellFormedResetToken = isWellFormedLinkToken;

export const resetPath = (token: string) => `/reset-password/${token}`;

export const resetUrl = (
  token: string,
  request: { host: string | null; proto: string | null },
) => absoluteUrl(resetPath(token), request);

/** The new password and its confirmation, checked as for invitations. */
export const parseNewPasswordForm = parseAcceptForm;

/**
 * Where reset emails come from: SMTP_URL and EMAIL_FROM, or else the
 * budget alerts' BUDGET_ALERT_SMTP_URL and BUDGET_ALERT_EMAIL_FROM, so a
 * mail server set up once serves both. Null when neither is complete, or
 * when a value isn't valid, so a mistake turns email off rather than
 * breaking the page.
 */
export function resetEmailConfig(
  env: Record<string, string | undefined>,
): Omit<EmailConfig, "to"> | null {
  const pick = (own: string, fallback: string) =>
    env[own]?.trim() || env[fallback]?.trim() || "";
  const smtpUrl = pick("SMTP_URL", "BUDGET_ALERT_SMTP_URL");
  const from = pick("EMAIL_FROM", "BUDGET_ALERT_EMAIL_FROM");
  if (!smtpUrl || !from) return null;
  if (!isSmtpUrl(smtpUrl) || !z.email().safeParse(from).success) return null;
  return { smtpUrl, from };
}

export function resetEmail(url: string): EmailContent {
  return {
    subject: `Set a new ${PRODUCT_NAME} password`,
    text: [
      `Someone, hopefully you, asked to set a new password for your ${PRODUCT_NAME} account.`,
      "",
      "Choose a new one here. The link works once, for the next hour:",
      url,
      "",
      "If you didn't ask, ignore this email: your password stays as it is.",
      "",
      `Sent by ${PRODUCT_NAME}.`,
      "",
    ].join("\n"),
  };
}

const requestEmail = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** The forgot-password form's email, normalized like account emails. */
export function parseResetRequest(
  formData: FormData,
): { ok: true; email: string } | { ok: false; error: string } {
  const raw = formData.get("email");
  const parsed = requestEmail.safeParse(typeof raw === "string" ? raw : "");
  return parsed.success
    ? { ok: true, email: parsed.data }
    : { ok: false, error: "Enter the email address you sign in with" };
}

/** What the forgot-password page says after a request. */
export interface ResetRequestState {
  error?: string;
  /** The same for every address, so it never says who has an account. */
  sent?: boolean;
}

/** One message for every unusable link, so none reveals more than another. */
export const INVALID_RESET_MESSAGE =
  "This password reset link can't be used. It may have expired or been used already. Ask for a new one.";

/** What the accounts page shows after an admin makes a reset link. */
export interface AdminResetState {
  error?: string;
  /** Shown once: only the link's hash is kept. */
  created?: { email: string; url: string; expiresAt: string };
}
