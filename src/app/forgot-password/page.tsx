import { AuthShell } from "../auth-shell";
import type { Metadata } from "next";
import Link from "next/link";
import { requestPasswordResetAction } from "./actions";
import { ResetRequestForm } from "./request-form";

export const metadata: Metadata = {
  title: "Forgot password",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Public: asks for a reset link by email. */
export default function ForgotPasswordPage() {
  return (
    <AuthShell>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">
          Forgot your password?
        </h1>
      </div>
      <p className="text-sm text-secondary">
        Enter the email you sign in with, and we&apos;ll send you a link to set
        a new password. An admin of your organization can also make you one on
        the accounts page.
      </p>
      <ResetRequestForm action={requestPasswordResetAction} />
      <Link href="/login" className="text-sm underline">
        Back to sign in
      </Link>
    </AuthShell>
  );
}
