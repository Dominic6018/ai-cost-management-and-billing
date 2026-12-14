import { AuthShell } from "../auth-shell";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { parseOidcConfig, ssoErrorMessage } from "@/lib/oidc";
import { safeRedirectPath } from "@/lib/sessions";
import { LoginForm } from "./login-form";
import { signUpDelivery } from "@/lib/sign-up";

export const metadata: Metadata = { title: "Sign in" };

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[];
    error?: string | string[];
  }>;
}) {
  const params = await searchParams;
  const next = safeRedirectPath(params.next);
  if (await getCurrentUser()) redirect(next);
  const oidc = parseOidcConfig(process.env);
  const error = ssoErrorMessage(params.error);

  return (
    <AuthShell>
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {oidc && (
        <a
          href={`/login/oidc?next=${encodeURIComponent(next)}`}
          className="btn btn-secondary px-4 py-2"
        >
          Sign in with {oidc.name}
        </a>
      )}
      <LoginForm next={next} />
      <div className="flex flex-col gap-2 text-sm">
        <Link href="/forgot-password" className="underline">
          Forgot your password?
        </Link>
        {signUpDelivery(process.env) ? (
          <p className="text-secondary">
            New here?{" "}
            <Link href="/signup" className="text-foreground underline">
              Get started for free
            </Link>
          </p>
        ) : (
          <p className="text-xs text-secondary">
            New here? Ask an admin of your organization for an invitation.
          </p>
        )}
      </div>
    </AuthShell>
  );
}
