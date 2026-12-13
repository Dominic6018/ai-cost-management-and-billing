/**
 * Signing up without an invitation: the email gets a six-digit code, and
 * entering it creates a new organization with the account as its admin.
 * A new account never joins an existing organization this way, so signing
 * up can't open anyone else's data.
 */

import { createHash, randomInt, randomBytes } from "node:crypto";
import { z } from "zod";
import type { EmailConfig, EmailContent } from "./email";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./passwords";
import { resetEmailConfig } from "./password-reset";
import { PRODUCT_NAME } from "./product";
import { SLUG_PATTERN } from "./projects";

/** A code in an inbox lasts 15 minutes. */
export const SIGN_UP_CODE_TTL_MS = 15 * 60 * 1000;
/** Wrong codes allowed before the code stops working. */
export const MAX_SIGN_UP_ATTEMPTS = 5;
export const SIGN_UP_CODE_LENGTH = 6;

/** A new code: six digits from a secure random source. */
export function generateSignUpCode(): string {
  return String(randomInt(0, 10 ** SIGN_UP_CODE_LENGTH)).padStart(
    SIGN_UP_CODE_LENGTH,
    "0",
  );
}

/** Stored instead of the code, tied to the address it was sent to. */
export function hashSignUpCode(email: string, code: string): string {
  return createHash("sha256")
    .update(`${email}\u0000${code}`, "utf8")
    .digest("hex");
}

/** What's typed into the code field, as digits only, or null. */
export function normalizeSignUpCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/[\s-]/g, "");
  return new RegExp(`^\\d{${SIGN_UP_CODE_LENGTH}}$`).test(digits)
    ? digits
    : null;
}

/**
 * How codes are delivered, or null when signing up is off: when
 * SIGN_UP=off, or when there's no mail server. In development without one,
 * codes are written to the server's console instead, so it can be tried.
 */
export type SignUpDelivery =
  { kind: "email"; config: Omit<EmailConfig, "to"> } | { kind: "console" };

export function signUpDelivery(
  env: Record<string, string | undefined>,
): SignUpDelivery | null {
  if (env.SIGN_UP?.trim().toLowerCase() === "off") return null;
  const config = resetEmailConfig(env);
  if (config) return { kind: "email", config };
  return env.NODE_ENV === "development" ? { kind: "console" } : null;
}

// --- The forms --------------------------------------------------------

export interface SignUpFormState {
  /** "details" asks for the account; "verify" asks for the emailed code. */
  step: "details" | "verify";
  email: string;
  organizationName: string;
  error?: string;
  /** Shown above the code field, e.g. after a new code is sent. */
  notice?: string;
}

export const EMPTY_SIGN_UP_FORM: SignUpFormState = {
  step: "details",
  email: "",
  organizationName: "",
};

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
const organizationSchema = z.string().trim().max(100);

/** The organization's name, or one made from the email when left empty. */
export function defaultOrganizationName(email: string): string {
  const local = email.split("@")[0] ?? "";
  const words = local
    .split(/[._+-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));
  const name = words.join(" ").slice(0, 80);
  return name ? `${name}'s team` : "My team";
}

export type ParseSignUpResult =
  | { ok: true; email: string; password: string; organizationName: string }
  | { ok: false; state: SignUpFormState };

export function parseSignUpForm(formData: FormData): ParseSignUpResult {
  const raw = {
    email: text(formData, "email"),
    organizationName: text(formData, "organizationName"),
  };
  const password = text(formData, "password");
  const confirm = text(formData, "confirmPassword");
  const fail = (error: string): ParseSignUpResult => ({
    ok: false,
    state: { step: "details", ...raw, error },
  });

  const email = emailSchema.safeParse(raw.email);
  if (!email.success) return fail("Enter your email address");
  const organization = organizationSchema.safeParse(raw.organizationName);
  if (!organization.success) {
    return fail("Keep the team name to 100 characters or fewer");
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return fail(
      `Choose a password of at least ${MIN_PASSWORD_LENGTH} characters`,
    );
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return fail(`Passwords can be at most ${MAX_PASSWORD_LENGTH} characters`);
  }
  if (password !== confirm) return fail("The two passwords don't match");
  return {
    ok: true,
    email: email.data,
    password,
    organizationName: organization.data || defaultOrganizationName(email.data),
  };
}

/** The address a code form is for, normalized like account emails. */
export function parseSignUpEmail(formData: FormData): string | null {
  const parsed = emailSchema.safeParse(text(formData, "email"));
  return parsed.success ? parsed.data : null;
}

/**
 * A slug for a new organization: the name's letters and digits, then a
 * random suffix, so two teams of the same name never collide.
 */
export function organizationSlug(name: string, suffix?: string): string {
  const base = name
    .normalize("NFKD")
    // Accents become their own marks once decomposed: drop them.
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  const tail = suffix ?? randomBytes(4).toString("hex").slice(0, 6);
  const slug = `${base || "team"}-${tail}`;
  return SLUG_PATTERN.test(slug) ? slug : `team-${tail}`;
}

// --- The emails -------------------------------------------------------

export function signUpCodeEmail(code: string): EmailContent {
  return {
    subject: `${code} is your ${PRODUCT_NAME} code`,
    text: [
      `Your ${PRODUCT_NAME} sign-up code is:`,
      "",
      `    ${code}`,
      "",
      "Enter it on the sign-up page to finish creating your account. It works for the next 15 minutes.",
      "",
      "If you didn't try to sign up, ignore this email: no account is created without the code.",
      "",
      `Sent by ${PRODUCT_NAME}.`,
      "",
    ].join("\n"),
  };
}

/**
 * Sent instead of a code when the email already has an account, so the
 * form itself never says which addresses do.
 */
export function existingAccountEmail(urls: {
  signIn: string;
  reset: string;
}): EmailContent {
  return {
    subject: `You already have a ${PRODUCT_NAME} account`,
    text: [
      `Someone, hopefully you, tried to sign up for ${PRODUCT_NAME} with this email, but it already has an account.`,
      "",
      `Sign in here: ${urls.signIn}`,
      `Forgot your password? Set a new one here: ${urls.reset}`,
      "",
      "If it wasn't you, ignore this email: nothing has changed.",
      "",
      `Sent by ${PRODUCT_NAME}.`,
      "",
    ].join("\n"),
  };
}

/** One message for every code that can't be used, as with reset links. */
export const INVALID_SIGN_UP_CODE_MESSAGE =
  "That code can't be used. It may be wrong, expired or already used. Check the latest email, or send a new code.";
