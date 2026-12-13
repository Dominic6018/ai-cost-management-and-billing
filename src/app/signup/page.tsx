import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwords";
import { PRODUCT_NAME } from "@/lib/product";
import { signUpDelivery } from "@/lib/sign-up";
import { signUpAction } from "./actions";
import { SignUpForm } from "./sign-up-form";

export const metadata: Metadata = { title: "Create your account" };

export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  if (await getCurrentUser()) redirect("/overview");
  const enabled = signUpDelivery(process.env) !== null;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-8 px-4 py-12">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-secondary">{PRODUCT_NAME}</p>
        <h1 className="page-title">Create your account</h1>
        {enabled && (
          <p className="text-sm text-secondary">
            Free and self-serve: you get your own workspace, with you as its
            admin. We&apos;ll email you a code to confirm it&apos;s your
            address.
          </p>
        )}
      </div>
      {enabled ? (
        <SignUpForm action={signUpAction} minLength={MIN_PASSWORD_LENGTH} />
      ) : (
        <p role="status" className="text-sm" data-status="unavailable">
          Signing up isn&apos;t available on this installation. Ask an admin of
          your organization for an invitation.
        </p>
      )}
      <p className="text-sm text-secondary">
        Already have an account?{" "}
        <Link href="/login" className="text-foreground underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}
