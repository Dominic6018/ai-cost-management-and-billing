"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { createSession } from "@/db/auth";
import { hitRateLimit } from "@/db/rate-limits";
import { completeSignUp, resendSignUpCode, startSignUp } from "@/db/sign-up";
import { sendEmail, type EmailContent } from "@/lib/email";
import { absoluteUrl } from "@/lib/links";
import { hashPassword } from "@/lib/passwords";
import { clientIp, RATE_LIMITS, rateLimitKey } from "@/lib/rate-limit";
import { SESSION_COOKIE } from "@/lib/sessions";
import {
  EMPTY_SIGN_UP_FORM,
  existingAccountEmail,
  INVALID_SIGN_UP_CODE_MESSAGE,
  normalizeSignUpCode,
  parseSignUpEmail,
  parseSignUpForm,
  signUpCodeEmail,
  signUpDelivery,
  type SignUpDelivery,
  type SignUpFormState,
} from "@/lib/sign-up";

const UNAVAILABLE =
  "Signing up isn't available here. Ask an admin of your organization for an invitation.";
const TOO_MANY = "Too many codes sent. Try again in an hour.";
const SEND_FAILED =
  "We couldn't send the email just now. Try again in a few minutes.";

async function deliver(
  delivery: SignUpDelivery,
  to: string,
  content: EmailContent,
): Promise<boolean> {
  if (delivery.kind === "console") {
    // Development without a mail server: the code goes to the terminal.
    console.info(`[sign-up] Email to ${to}: ${content.subject}`);
    return true;
  }
  try {
    await sendEmail({ ...delivery.config, to: [to] }, content);
    return true;
  } catch (error) {
    console.error(
      "Sign-up email failed:",
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/** Counts a code sent to `email`, per address and per client. */
async function sendLimited(email: string, ip: string): Promise<boolean> {
  const [byEmail, byIp] = await Promise.all([
    hitRateLimit(
      db,
      RATE_LIMITS.signUpEmail,
      rateLimitKey(RATE_LIMITS.signUpEmail, email),
    ),
    hitRateLimit(
      db,
      RATE_LIMITS.signUpIp,
      rateLimitKey(RATE_LIMITS.signUpIp, ip),
    ),
  ]);
  return byEmail.limited || byIp.limited;
}

/**
 * The sign-up page's one form, in two steps. `intent` says what was
 * pressed: "start" sends a code, "resend" sends a new one, "verify" checks
 * it and creates the account, and "restart" goes back to the first step.
 *
 * Every address gets the same answer: one that already has an account is
 * emailed a note saying so instead of a code, so the form can't be used to
 * find out who has an account.
 */
export async function signUpAction(
  previous: SignUpFormState | undefined,
  formData: FormData,
): Promise<SignUpFormState> {
  const delivery = signUpDelivery(process.env);
  if (!delivery) return { ...EMPTY_SIGN_UP_FORM, error: UNAVAILABLE };
  const intent = formData.get("intent");
  const request = await headers();
  const ip = clientIp(request);

  if (intent === "restart") {
    return {
      ...EMPTY_SIGN_UP_FORM,
      email: previous?.email ?? "",
      organizationName: previous?.organizationName ?? "",
    };
  }

  if (intent === "resend" || intent === "verify") {
    const email = parseSignUpEmail(formData);
    if (!email) return EMPTY_SIGN_UP_FORM;
    const verifyState: SignUpFormState = {
      step: "verify",
      email,
      organizationName: previous?.organizationName ?? "",
    };

    if (intent === "resend") {
      if (await sendLimited(email, ip))
        return { ...verifyState, error: TOO_MANY };
      const resent = await resendSignUpCode(db, email);
      if (resent) {
        const sent = await deliver(
          delivery,
          email,
          signUpCodeEmail(resent.code),
        );
        if (!sent) return { ...verifyState, error: SEND_FAILED };
      }
      return { ...verifyState, notice: `We sent a new code to ${email}.` };
    }

    const code = normalizeSignUpCode(formData.get("code"));
    if (!code) {
      return {
        ...verifyState,
        error: "Enter the 6-digit code from the email",
      };
    }
    const limited = await hitRateLimit(
      db,
      RATE_LIMITS.signUpVerifyIp,
      rateLimitKey(RATE_LIMITS.signUpVerifyIp, ip),
    );
    if (limited.limited) {
      return {
        ...verifyState,
        error: "Too many codes tried. Try again in 15 minutes.",
      };
    }
    const result = await db.transaction((tx) =>
      completeSignUp(tx, { email, code }),
    );
    if (!result.ok) {
      return {
        ...verifyState,
        error:
          result.error === "email_taken"
            ? "An account already exists for this email. Sign in instead."
            : INVALID_SIGN_UP_CODE_MESSAGE,
      };
    }

    const { token, expiresAt } = await createSession(db, result.user.id);
    (await cookies()).set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: expiresAt,
    });
    redirect("/overview?welcome=1");
  }

  const parsed = parseSignUpForm(formData);
  if (!parsed.ok) return parsed.state;
  // Hashed for every request, so the answer takes as long either way.
  const passwordHash = await hashPassword(parsed.password);
  const details: SignUpFormState = {
    step: "details",
    email: parsed.email,
    organizationName: parsed.organizationName,
  };
  if (await sendLimited(parsed.email, ip)) {
    return { ...details, error: TOO_MANY };
  }

  const started = await startSignUp(db, { ...parsed, passwordHash });
  const site = {
    host: request.get("x-forwarded-host") ?? request.get("host"),
    proto: request.get("x-forwarded-proto"),
  };
  const content =
    started.status === "code"
      ? signUpCodeEmail(started.code)
      : existingAccountEmail({
          signIn: absoluteUrl("/login", site),
          reset: absoluteUrl("/forgot-password", site),
        });
  if (!(await deliver(delivery, parsed.email, content))) {
    return { ...details, error: SEND_FAILED };
  }
  return {
    ...details,
    step: "verify",
    notice: `We sent a 6-digit code to ${parsed.email}.`,
  };
}
