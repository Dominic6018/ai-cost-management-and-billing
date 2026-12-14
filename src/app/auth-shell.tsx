import Link from "next/link";
import type { ReactNode } from "react";
import { PRODUCT_NAME, PRODUCT_SECONDARY_TAGLINE } from "@/lib/product";
import { BrandMark } from "./dashboard-nav";
import "./landing/landing.css";

// Each claim here is something the product does today; keep it that way.
const POINTS = [
  "Every AI API call priced exactly, by customer, feature and model",
  "Monthly budgets with alerts by email, Slack or webhook",
  "Usage billed to your customers, with draft invoices in Stripe",
];

/**
 * The frame of the account pages (sign in, sign up, passwords and
 * invitations), in the landing page's style: the dark aurora panel with
 * what the product does, and the form beside it. On small screens the
 * panel gives way to the form.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  const [costs, earns] = PRODUCT_SECONDARY_TAGLINE.split(". ");
  return (
    <div className="lp min-h-screen lg:grid lg:grid-cols-[1.1fr_1fr]">
      <aside className="lp-stage theme-dark hidden flex-col justify-between p-12 lg:flex xl:p-16">
        <div className="lp-aurora" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div className="lp-grid" aria-hidden="true" />

        <Link href="/" aria-label={`${PRODUCT_NAME} home`} className="w-fit">
          <BrandMark />
        </Link>

        <div className="flex max-w-lg flex-col gap-8">
          <h2
            className="lp-display"
            style={
              {
                "--lp-size": "clamp(2.25rem, 3.4vw, 3.25rem)",
              } as React.CSSProperties
            }
          >
            <span
              className="lp-word block"
              style={{ "--i": 0 } as React.CSSProperties}
            >
              {`${costs}.`}
            </span>
            <span
              className="lp-word lp-gradient-text block"
              style={{ "--i": 2 } as React.CSSProperties}
            >
              {earns}
            </span>
          </h2>
          <ul
            className="lp-fade-in flex flex-col gap-3 text-secondary"
            style={{ "--d": "500ms" } as React.CSSProperties}
          >
            {POINTS.map((point) => (
              <li key={point} className="flex items-start gap-3">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-strong">
                  <svg
                    viewBox="0 0 16 16"
                    className="size-3"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 8.5l3 3 7-7"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-muted">
          Open source under the MIT license · Only token counts are sent, never
          prompts or responses
        </p>
      </aside>

      <main className="flex min-h-screen flex-col px-5 py-6 sm:px-8">
        {/* Small screens: the panel, cut down to a band above the form. */}
        <div className="lp-stage theme-dark -mx-5 -mt-6 flex flex-col gap-6 px-5 pt-6 pb-8 sm:-mx-8 sm:px-8 lg:hidden">
          <div className="lp-aurora" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="flex items-center justify-between">
            <Link href="/" aria-label={`${PRODUCT_NAME} home`}>
              <BrandMark />
            </Link>
            <Link
              href="/"
              className="text-sm text-secondary hover:text-foreground"
            >
              ← Back to home
            </Link>
          </div>
          <p className="text-2xl leading-tight font-semibold tracking-tight">
            {`${costs}.`} <span className="lp-gradient-text">{earns}</span>
          </p>
        </div>
        <div className="hidden justify-end lg:flex">
          <Link
            href="/"
            className="text-sm text-secondary hover:text-foreground"
          >
            ← Back to home
          </Link>
        </div>
        <div
          className="lp-fade-in mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 py-12"
          style={{ "--d": "100ms" } as React.CSSProperties}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
