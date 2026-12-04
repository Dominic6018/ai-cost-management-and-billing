"use client";

import Link from "next/link";
import { useEffect } from "react";

/**
 * Shown in place of a page that failed to render. It says so plainly,
 * offers a retry, and gives the reference to look up in the server log.
 */
export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest =
    error && typeof error === "object" && "digest" in error
      ? String((error as { digest?: unknown }).digest ?? "")
      : "";

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div
        role="alert"
        className="card flex w-full max-w-md flex-col items-start gap-4 p-6"
      >
        <span
          className="icon-tile bg-danger-soft text-danger"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            className="size-[18px]"
          >
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 7.5v5M12 16v.01" />
          </svg>
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="section-title">This page couldn&apos;t load</h1>
          <p className="text-sm text-secondary">
            Something went wrong on the server. Nothing was changed. Try again,
            and if it keeps happening, check the server log.
          </p>
          {digest && (
            <p className="text-xs text-muted">
              Reference <code>{digest}</code>
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => retry()}
            className="btn btn-primary px-4 py-2"
          >
            Try again
          </button>
          <Link href="/overview" className="btn btn-secondary px-4 py-2">
            Go to overview
          </Link>
        </div>
      </div>
    </main>
  );
}
