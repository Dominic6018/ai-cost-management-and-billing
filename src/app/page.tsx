import Link from "next/link";
import type { ReactNode } from "react";
import {
  PRODUCT_CATEGORY,
  PRODUCT_NAME,
  PRODUCT_SECONDARY_TAGLINE,
  PRODUCT_TAGLINE,
  PRODUCT_VERSION,
  REPOSITORY_URL,
} from "@/lib/product";
import { signUpDelivery } from "@/lib/sign-up";
import { BrandMark } from "./dashboard-nav";
import { FlowDiagram } from "./landing/flow-diagram";
import { HeroDashboard } from "./landing/hero-dashboard";
import { LandingMotion } from "./landing/landing-motion";
import "./landing/landing.css";

// Whether signing up is on depends on the running server's settings.
export const dynamic = "force-dynamic";

// Each claim here is something the product does today; keep it that way.
const VALUE: {
  title: string;
  outcome: string;
  body: string;
  icon: ReactNode;
}[] = [
  {
    title: "AI cost intelligence",
    outcome: "Understand where every AI dollar goes.",
    body: "Every request is priced exactly, at the rate in effect when it ran, and broken down by customer, feature, agent run, model and project. See why spend changed, and check the totals against your provider bills.",
    icon: <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />,
  },
  {
    title: "Budget and spend control",
    outcome: "Prevent unexpected AI expenses.",
    body: "Monthly and per-run budgets with alerts by email, Slack or webhook, month-end forecasts and spike detection. Agents that check before each step stop before they go over.",
    icon: <path d="M4 18a8 8 0 1 1 16 0M12 18l4-5" />,
  },
  {
    title: "Usage-based billing",
    outcome: "Turn AI consumption into customer revenue.",
    body: "Plans with a monthly fee, included usage and a markup, monthly usage charges, prepaid credit, and draft invoices in Stripe for you to review and send.",
    icon: (
      <>
        <path d="M6 3h9l4 4v14H6z" />
        <path d="M9 12h7M9 16h5" />
      </>
    ),
  },
  {
    title: "Customer margins",
    outcome: "Know which customers earn more than they cost.",
    body: "Each customer's revenue next to the AI API cost of serving them, month by month. Customers get a read-only portal with their own statement, never your costs.",
    icon: (
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 11l2.5-2.5L22 11M19.5 8.5V17" />
      </>
    ),
  },
  {
    title: "Multi-provider visibility",
    outcome: "All of your AI spend in one place.",
    body: "OpenAI, Anthropic and Google Gemini through drop-in TypeScript and Python clients or OpenTelemetry, including streaming, batch and cached tokens. Other providers report through the HTTP API.",
    icon: (
      <>
        <circle cx="5" cy="6" r="2" />
        <circle cx="5" cy="18" r="2" />
        <circle cx="19" cy="12" r="2.5" />
        <path d="M7 6.5c5 .5 6 5.5 9.5 5.5M7 17.5c5-.5 6-5.5 9.5-5.5" />
      </>
    ),
  },
  {
    title: "Self-hosted infrastructure",
    outcome: "Keep financial data under your control.",
    body: "Runs on your infrastructure with Docker, or on Vercel with your own Postgres. Only token counts are sent, never prompts or responses. Roles, single sign-on and an audit log are included.",
    icon: <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />,
  },
];

const STEPS = [
  {
    title: "Report usage",
    body: "Wrap your provider calls with a client, send OpenTelemetry traces, or post token counts to the API.",
  },
  {
    title: "See the cost",
    body: "Each request is priced against dated, sourced model prices and attributed to the customer, feature and run behind it.",
  },
  {
    title: "Control and bill it",
    body: "Hold spend within budget, charge customers for what they used, and compare what each one earns with what they cost.",
  },
];

const AUDIENCES = [
  "AI-powered SaaS companies",
  "AI agent and automation agencies",
  "AI application development companies",
  "Enterprise AI engineering teams",
  "Businesses running multi-tenant AI applications",
];

const TRUST = [
  { figure: "MIT", label: "Open source under the MIT license" },
  { figure: "0", label: "Prompts or responses stored: only token counts" },
  { figure: "Exact", label: "Money arithmetic, never floating point" },
  { figure: "Hashed", label: "API keys and sessions stored only as hashes" },
];

const HEADLINE: { words: string; className?: string }[] = [
  { words: "Control AI costs." },
  { words: "Monetize usage.", className: "lp-gradient-text" },
  { words: "Protect your margins.", className: "text-secondary" },
];

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="size-5"
    >
      {children}
    </svg>
  );
}

function Arrow() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4" fill="none">
      <path
        d="M3 8h10M9 4l4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The calls to action, shared by the hero and the closing section. */
function Actions({ canSignUp }: { canSignUp: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {canSignUp && (
        <Link
          href="/signup"
          className="btn btn-primary cta-glow px-5 py-3 text-[15px]"
          data-testid="sign-up-cta"
        >
          Get started for free
          <Arrow />
        </Link>
      )}
      <Link
        href="/login"
        className={`btn ${canSignUp ? "btn-secondary" : "btn-primary"} px-5 py-3 text-[15px]`}
      >
        Sign in
      </Link>
      <a
        href={REPOSITORY_URL}
        className="btn px-4 py-3 text-[15px] text-secondary hover:text-foreground"
      >
        View on GitHub
      </a>
    </div>
  );
}

export default function Home() {
  const canSignUp = signUpDelivery(process.env) !== null;
  let wordIndex = 0;

  return (
    <div className="lp">
      <LandingMotion />

      <header className="lp-header theme-dark">
        <div className="mx-auto flex max-w-7xl items-center gap-8 px-5 py-3.5 sm:px-8">
          <Link href="/" aria-label={`${PRODUCT_NAME} home`}>
            <BrandMark />
          </Link>
          <nav
            aria-label="Page"
            className="hidden gap-6 text-sm text-secondary md:flex"
          >
            <a href="#features" className="hover:text-foreground">
              Features
            </a>
            <a href="#how" className="hover:text-foreground">
              How it works
            </a>
            <a href="#trust" className="hover:text-foreground">
              Open source
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/login"
              className="btn px-3 py-1.5 text-secondary hover:text-foreground"
            >
              Sign in
            </Link>
            {canSignUp && (
              <Link href="/signup" className="btn btn-primary px-3.5 py-1.5">
                Get started
              </Link>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero: the headline over a slow aurora, the product beneath it. */}
        <section
          className="lp-stage theme-dark pt-32 pb-20 sm:pt-40 sm:pb-28"
          data-motion
        >
          <div className="lp-aurora" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="lp-grid" aria-hidden="true" />

          <div className="mx-auto flex max-w-7xl flex-col items-center gap-8 px-5 text-center sm:px-8">
            <p
              className="lp-fade-in inline-flex items-center gap-2 rounded-full border border-line bg-card/60 px-3 py-1 text-xs text-secondary"
              style={{ "--d": "0ms" } as React.CSSProperties}
            >
              <span className="size-1.5 rounded-full bg-accent" />
              {PRODUCT_CATEGORY} · Open source
            </p>
            <h1 className="lp-display max-w-5xl">
              {/* Read once as a sentence; the animated words are for the eye. */}
              <span className="sr-only">{PRODUCT_TAGLINE}</span>
              {HEADLINE.map((line) => (
                <span key={line.words} className="block" aria-hidden="true">
                  {line.words.split(" ").map((word) => (
                    <span
                      key={word}
                      className={`lp-word mr-[0.24em] last:mr-0 ${line.className ?? ""}`}
                      style={{ "--i": wordIndex++ } as React.CSSProperties}
                    >
                      {word}
                    </span>
                  ))}
                </span>
              ))}
            </h1>
            <p
              className="lp-fade-in max-w-2xl text-lg text-secondary sm:text-xl"
              style={{ "--d": "650ms" } as React.CSSProperties}
            >
              {PRODUCT_NAME} is an open-source AI cost intelligence and
              usage-based billing platform. Track what every API call costs,
              keep spending within budget, bill customers for their usage, and
              see which customers are worth serving.
            </p>
            <div
              className="lp-fade-in"
              style={{ "--d": "800ms" } as React.CSSProperties}
            >
              <Actions canSignUp={canSignUp} />
            </div>
          </div>

          <div
            className="lp-fade-in mx-auto mt-16 max-w-6xl px-5 sm:mt-20 sm:px-8"
            style={{ "--d": "450ms" } as React.CSSProperties}
          >
            <HeroDashboard />
            <p className="mt-6 text-center text-xs text-muted">
              Illustrative data. Your dashboard shows your own usage.
            </p>
          </div>
        </section>

        {/* Who it's for, drifting past. */}
        <section
          aria-label="Built for"
          className="border-y border-line bg-card py-5"
          data-motion
        >
          <div className="lp-marquee overflow-hidden">
            <ul className="lp-marquee-track">
              {[0, 1].map((copy) =>
                AUDIENCES.map((audience) => (
                  <li
                    key={`${copy}-${audience}`}
                    aria-hidden={copy === 1}
                    className="flex shrink-0 items-center gap-10 pr-10 text-sm font-medium whitespace-nowrap text-secondary"
                  >
                    {audience}
                    <span className="size-1 rounded-full bg-accent" />
                  </li>
                )),
              )}
            </ul>
          </div>
        </section>

        {/* The idea in one picture: spend in, revenue out. */}
        <section
          aria-labelledby="flow"
          className="mx-auto max-w-7xl px-5 py-24 sm:px-8 sm:py-32"
          data-motion
        >
          <div data-reveal className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-semibold text-accent-strong">
              From AI spend to AI revenue
            </p>
            <h2
              id="flow"
              className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl"
            >
              One meter between your AI providers and your customers.
            </h2>
            <p className="mt-5 text-lg text-secondary">
              Every call to OpenAI, Anthropic or Gemini is priced the moment it
              happens, then held to a budget and billed to the customer who made
              it.
            </p>
          </div>
          <div data-reveal className="mt-14">
            <FlowDiagram />
          </div>
        </section>

        {/* What it does. */}
        <section
          id="features"
          aria-labelledby="value"
          className="scroll-mt-20 bg-subtle/60 py-24 sm:py-32"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div data-reveal className="max-w-2xl">
              <h2
                id="value"
                className="text-3xl font-semibold tracking-tight sm:text-5xl"
              >
                Everything between the API call{" "}
                <span className="text-secondary">and the invoice.</span>
              </h2>
            </div>
            <ul className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {VALUE.map((item, index) => (
                <li
                  key={item.title}
                  data-reveal
                  style={{ "--i": index % 3 } as React.CSSProperties}
                  className="lp-glow-card card flex flex-col gap-3 p-6"
                >
                  <span className="icon-tile flex size-10 items-center justify-center">
                    <Icon>{item.icon}</Icon>
                  </span>
                  <h3 className="mt-2 text-sm font-medium text-secondary">
                    {item.title}
                  </h3>
                  <p className="text-lg font-semibold tracking-tight">
                    {item.outcome}
                  </p>
                  <p className="text-sm text-secondary">{item.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* How it works, with the real client code. */}
        <section
          id="how"
          aria-labelledby="how-title"
          className="mx-auto grid max-w-7xl scroll-mt-20 gap-14 px-5 py-24 sm:px-8 sm:py-32 lg:grid-cols-2 lg:items-center"
        >
          <div data-reveal>
            <p className="text-sm font-semibold text-accent-strong">
              How it works
            </p>
            <h2
              id="how-title"
              className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl"
            >
              A few lines of code to your first number.
            </h2>
            <ol className="relative mt-10 flex flex-col gap-8">
              <span
                aria-hidden="true"
                className="absolute top-2 bottom-2 left-[19px] w-px bg-line"
              />
              {STEPS.map((step, index) => (
                <li key={step.title} className="relative flex gap-5">
                  <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-card font-mono text-sm text-accent-strong">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="pt-1.5">
                    <h3 className="font-semibold">{step.title}</h3>
                    <p className="mt-1 text-secondary">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div data-reveal style={{ "--i": 1 } as React.CSSProperties}>
            <div className="lp-window theme-dark overflow-hidden rounded-2xl bg-card">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-xs text-secondary">
                <span className="flex gap-1.5">
                  <span className="size-2.5 rounded-full bg-line-strong" />
                  <span className="size-2.5 rounded-full bg-line-strong" />
                  <span className="size-2.5 rounded-full bg-line-strong" />
                </span>
                <span className="ml-2 font-mono">app.ts</span>
              </div>
              <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-6 text-secondary">
                <code>
                  <span className="text-info">import</span>
                  {" { createCostTracker } "}
                  <span className="text-info">from</span>{" "}
                  <span className="text-accent-strong">
                    &quot;./cost-tracker&quot;
                  </span>
                  ;{"\n\n"}
                  <span className="text-info">const</span> tracker ={" "}
                  <span className="text-foreground">createCostTracker</span>
                  {"({ baseUrl, apiKey });\n\n"}
                  <span className="text-muted">
                    {
                      "// Same response back; usage is priced in the background.\n"
                    }
                  </span>
                  <span className="text-info">const</span> reply ={" "}
                  <span className="text-info">await</span> tracker.
                  <span className="text-foreground">track</span>
                  {"(\n  openai.chat.completions."}
                  <span className="text-foreground">create</span>
                  {"({ model: "}
                  <span className="text-accent-strong">
                    &quot;gpt-4.1&quot;
                  </span>
                  {", messages }),\n  { metadata: { feature: "}
                  <span className="text-accent-strong">
                    &quot;support-chat&quot;
                  </span>
                  {" } },\n);"}
                </code>
              </pre>
              <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3 text-xs text-secondary">
                {["TypeScript", "Python", "OpenTelemetry", "HTTP API"].map(
                  (name) => (
                    <span key={name} className="badge badge-neutral">
                      {name}
                    </span>
                  ),
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Why it can be trusted with money. */}
        <section
          id="trust"
          aria-labelledby="trust-title"
          className="scroll-mt-20 border-t border-line py-24 sm:py-32"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <h2
              id="trust-title"
              data-reveal
              className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl"
            >
              Built to be trusted with money.
            </h2>
            <ul className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
              {TRUST.map((point, index) => (
                <li
                  key={point.label}
                  data-reveal
                  style={{ "--i": index } as React.CSSProperties}
                  className="flex flex-col gap-2 bg-card p-6 sm:p-8"
                >
                  <span className="text-4xl font-semibold tracking-tight text-accent-strong">
                    {point.figure}
                  </span>
                  <span className="text-secondary">{point.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* The closing call to action. */}
        <section className="lp-stage theme-dark py-28 sm:py-36" data-motion>
          <div className="lp-aurora" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="lp-grid" aria-hidden="true" />
          <div
            data-reveal
            className="mx-auto flex max-w-4xl flex-col items-center gap-8 px-5 text-center sm:px-8"
          >
            <h2
              className="lp-display"
              style={
                {
                  "--lp-size": "clamp(2.2rem, 5vw, 4.25rem)",
                } as React.CSSProperties
              }
            >
              {PRODUCT_SECONDARY_TAGLINE.split(". ").map((sentence, i, all) => (
                <span
                  key={sentence}
                  className={`block ${i === all.length - 1 ? "lp-gradient-text" : ""}`}
                >
                  {i < all.length - 1 ? `${sentence}.` : sentence}
                </span>
              ))}
            </h2>
            <p className="max-w-xl text-lg text-secondary">
              {canSignUp
                ? "Free and open source. Sign up for your own workspace in a minute, or run it on your own infrastructure."
                : "Free and open source, to run on your own infrastructure."}
            </p>
            <Actions canSignUp={canSignUp} />
          </div>
        </section>
      </main>

      <footer className="theme-dark bg-[#050b08] text-sm text-secondary">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-8 sm:px-8">
          <BrandMark />
          <span>
            {`${PRODUCT_NAME} ${PRODUCT_VERSION}`} · MIT license · Self-hosted,
            with no prompt data stored
          </span>
          <a href={REPOSITORY_URL} className="underline underline-offset-4">
            Source and documentation
          </a>
        </div>
      </footer>
    </div>
  );
}
