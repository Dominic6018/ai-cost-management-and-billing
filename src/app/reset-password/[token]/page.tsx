import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { findUsableResetLink } from "@/db/password-reset";
import { INVALID_RESET_MESSAGE } from "@/lib/password-reset";
import { MIN_PASSWORD_LENGTH } from "@/lib/passwords";
import { PRODUCT_NAME } from "@/lib/product";
import { AcceptForm } from "../../invite/[token]/accept-form";
import { resetPasswordAction } from "./actions";

export const metadata: Metadata = {
  title: "Set a new password",
  // The link is the credential: keep it out of Referer headers and search.
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** Public: the link itself is the permission to set the password. */
export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const account = await findUsableResetLink(db, token);

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-8 px-4 py-12">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-foreground/60">{PRODUCT_NAME}</p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Set a new password
        </h1>
      </div>
      {account ? (
        <>
          <p className="text-sm text-foreground/70">
            {`For ${account.email}. Setting it signs this account out everywhere else, and this link stops working.`}
          </p>
          <AcceptForm
            action={resetPasswordAction.bind(null, token)}
            email={account.email}
            minLength={MIN_PASSWORD_LENGTH}
            submit="Set password and sign in"
            submitting="Setting your password…"
          />
        </>
      ) : (
        <>
          <p role="alert" className="text-sm" data-status="invalid">
            {INVALID_RESET_MESSAGE}
          </p>
          <Link href="/forgot-password" className="text-sm underline">
            Ask for a new link
          </Link>
        </>
      )}
    </main>
  );
}
