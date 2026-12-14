import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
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
import { BudgetField } from "./landing/budget-field";
import { serif } from "./landing/fonts";
import { HeroDashboard } from "./landing/hero-dashboard";
import { HeroVideo } from "./landing/hero-video";
import { LandingMotion } from "./landing/landing-motion";
import {
  BillScene,
  LimitScene,
  MarginScene,
  MeterScene,
} from "./landing/scenes";
import "./landing/landing.css";

// Whether signing up is on depends on the running server's settings.
export const dynamic = "force-dynamic";

function vars(values: Record<string, string | number>) {
  return values as CSSProperties;
}

// Each claim here is something the product does today; keep it that way.
const CHAPTERS: {
  key: string;
  title: string;
  heading: ReactNode;
  body: string;
  facts: string[];
  scene: ReactNode;
}[] = [
  {
    key: "meter",
    title: "AI cost intelligence",
    heading: (
      <>
        Every request, <em>priced.</em>
      </>
    ),
    body: "Every request is priced exactly, at the rate in effect when it ran, and broken down by customer, feature, agent run, model and project. See why spend changed, and check the totals against your provider bills.",
    facts: ["Dated, sourced model prices", "Streaming, batch, cached tokens"],
    scene: <MeterScene />,
  },
  {
    key: "limit",
    title: "Budget and spend control",
    heading: (
      <>
        Budgets that <em>hold.</em>
      </>
    ),
    body: "Monthly and per-run budgets with alerts by email, Slack or webhook, month-end forecasts and spike detection. Agents that check before each step stop before they go over.",
    facts: ["Alerts at 80% and 100%", "Run limits and a circuit breaker"],
    scene: <LimitScene />,
  },
  {
    key: "bill",
    title: "Usage-based billing",
    heading: (
      <>
        Usage becomes <em>revenue.</em>
      </>
    ),
    body: "Plans with a monthly fee, included usage and a markup, monthly usage charges, prepaid credit, and draft invoices in Stripe for you to review and send.",
    facts: ["Draft invoices in Stripe", "Late usage trued up next month"],
    scene: <BillScene />,
  },
  {
    key: "margin",
    title: "Customer margins",
    heading: (
      <>
        Know who&apos;s worth <em>serving.</em>
      </>
    ),
    body: "Each customer's revenue next to the AI API cost of serving them, month by month. Customers get a read-only portal with their own statement, never your costs.",
    facts: ["Flags customers who cost more", "A portal for each customer"],
    scene: <MarginScene />,
  },
];

const PROVIDERS = [
  "OpenAI",
  "Anthropic",
  "Google Gemini",
  "OpenTelemetry",
  "HTTP API",
];

const AUDIENCES = [
  "AI-powered SaaS companies",
  "AI agent and automation agencies",
  "AI application developers",
  "Enterprise AI engineering teams",
  "Multi-tenant AI applications",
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

const TRUST = [
  { figure: "MIT", label: "Open source under the MIT license." },
  { figure: "0", label: "Prompts or responses stored. Only token counts." },
  { figure: "Exact", label: "Money arithmetic, never floating point." },
  { figure: "Hashed", label: "API keys and sessions, stored only as hashes." },
];

const STATEMENT =
  "One meter between your AI providers and your customers. Every call to OpenAI, Anthropic or Gemini is priced the moment it happens, held to a budget, and billed to the customer who made it.";

const HEADLINE: { words: string; className?: string }[] = [
  { words: "Control AI costs." },
  { words: "Monetize usage.", className: "lp-accent-word" },
  { words: "Protect your margins.", className: "lp-dim" },
];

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
function Actions({
  canSignUp,
  className = "",
}: {
  canSignUp: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      {canSignUp && (
        <Link
          href="/signup"
          className="lp-button lp-button-primary"
          data-testid="sign-up-cta"
        >
          Get started for free
          <Arrow />
        </Link>
      )}
      <Link
        href="/login"
        className={`lp-button ${canSignUp ? "lp-button-ghost" : "lp-button-primary"}`}
      >
        Sign in
      </Link>
      <a href={REPOSITORY_URL} className="lp-button lp-button-link">
        View on GitHub
      </a>
    </div>
  );
}

/** A band of words that drifts sideways; the second copy is for the eye. */
function Marquee({
  items,
  className,
  reverse = false,
}: {
  items: string[];
  className?: string;
  reverse?: boolean;
}) {
  return (
    <div className={`lp-marquee ${className ?? ""}`}>
      <ul className={`lp-marquee-track ${reverse ? "is-reverse" : ""}`}>
        {[0, 1].map((copy) =>
          items.map((item) => (
            <li
              key={`${copy}-${item}`}
              aria-hidden={copy === 1}
              className="lp-marquee-item"
            >
              {item}
              <span className="lp-marquee-mark" aria-hidden="true" />
            </li>
          )),
        )}
      </ul>
    </div>
  );
}

export default function Home() {
  const canSignUp = signUpDelivery(process.env) !== null;
  const statementWords = STATEMENT.split(" ");
  let wordIndex = 0;

  return (
    <div className={`lp ${serif.variable}`}>
      <LandingMotion />

      <header className="lp-header theme-dark">
        <div className="mx-auto flex max-w-[88rem] items-center gap-8 px-5 py-3.5 sm:px-10">
          <Link href="/" aria-label={`${PRODUCT_NAME} home`}>
            <BrandMark />
          </Link>
          <nav aria-label="Page" className="lp-nav hidden md:flex">
            <a href="#product">Product</a>
            <a href="#how">How it works</a>
            <a href="#trust">Open source</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/login" className="lp-nav-link">
              Sign in
            </Link>
            {canSignUp && (
              <Link href="/signup" className="lp-button lp-button-small">
                Get started
              </Link>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero: the headline above a field of spend you can cap. */}
        <section className="lp-hero" data-motion>
          <BudgetField />
          <div className="lp-hero-copy mx-auto max-w-[88rem] px-5 text-center sm:px-10">
            <p className="lp-eyebrow lp-fade-in" style={vars({ "--d": "0ms" })}>
              <span className="lp-eyebrow-dot" />
              {PRODUCT_CATEGORY} · Open source
            </p>
            <h1 className="lp-display lp-hero-title mt-6">
              {/* Read once as a sentence; the animated words are for the eye. */}
              <span className="sr-only">{PRODUCT_TAGLINE}</span>
              {HEADLINE.map((line) => (
                <span key={line.words} className="block" aria-hidden="true">
                  {line.words.split(" ").map((word) => (
                    <span key={word} className="lp-word-mask">
                      <span
                        className={`lp-word ${line.className ?? ""}`}
                        style={vars({ "--i": wordIndex++ })}
                      >
                        {word}
                      </span>
                    </span>
                  ))}
                </span>
              ))}
            </h1>
            <div
              className="lp-fade-in mx-auto mt-6 flex max-w-2xl flex-col items-center gap-6"
              style={vars({ "--d": "700ms" })}
            >
              <p className="text-lg leading-relaxed text-[var(--lp-paper-soft)]">
                {PRODUCT_NAME} is an open-source AI cost intelligence and
                usage-based billing platform. Track what every API call costs,
                keep spending within budget, bill customers for their usage, and
                see which customers are worth serving.
              </p>
              <Actions canSignUp={canSignUp} className="justify-center" />
            </div>
          </div>
          <div
            className="lp-fade-in mx-auto max-w-[88rem] px-5 sm:px-10"
            style={vars({ "--d": "900ms" })}
          >
            <HeroVideo />
          </div>
        </section>

        {/* Who it's for, drifting past. */}
        <section
          aria-label="Built for"
          className="lp-band lp-band-paper"
          data-motion
        >
          <Marquee items={AUDIENCES} className="lp-marquee-serif" />
        </section>

        {/* The idea in one sentence, inked in as it scrolls past. */}
        <section className="lp-paper">
          <div className="mx-auto grid max-w-[88rem] gap-10 px-5 py-28 sm:px-10 sm:py-40 lg:grid-cols-[14rem_1fr]">
            <p className="lp-label">From AI spend to AI revenue</p>
            <p className="lp-statement" data-progress>
              {statementWords.map((word, i) => (
                <span
                  key={`${i}-${word}`}
                  style={vars({
                    "--k": (i / statementWords.length).toFixed(3),
                  })}
                >
                  {word}{" "}
                </span>
              ))}
            </p>
          </div>
        </section>

        {/* The product, unfolding toward the reader. */}
        <section
          id="product"
          aria-labelledby="product-title"
          className="lp-paper scroll-mt-16"
          data-motion
        >
          <div className="mx-auto max-w-[88rem] px-5 sm:px-10">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <h2 id="product-title" className="lp-heading max-w-3xl">
                Everything between the API call <em>and the invoice.</em>
              </h2>
              <p className="lp-label">Illustrative data</p>
            </div>
            <div className="lp-unfold mt-14" data-progress>
              <HeroDashboard />
            </div>
          </div>
        </section>

        {/* Four chapters, each with its own picture. */}
        <section aria-label="What it does" className="lp-paper">
          <ol className="mx-auto max-w-[88rem] px-5 pt-28 pb-10 sm:px-10 sm:pt-40">
            {CHAPTERS.map((chapter, index) => (
              <li key={chapter.key} className="lp-chapter">
                <div className="lp-chapter-copy" data-reveal>
                  <p className="lp-label">
                    <span className="lp-chapter-number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    {chapter.title}
                  </p>
                  <h3 className="lp-heading mt-6">{chapter.heading}</h3>
                  <p className="mt-6 max-w-lg text-lg leading-relaxed text-[var(--lp-ink-soft)]">
                    {chapter.body}
                  </p>
                  <ul className="mt-8 flex flex-wrap gap-2">
                    {chapter.facts.map((fact) => (
                      <li key={fact} className="lp-fact">
                        {fact}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="lp-chapter-scene">{chapter.scene}</div>
              </li>
            ))}
          </ol>
        </section>

        {/* The providers, in a colour block. */}
        <section
          aria-labelledby="providers-title"
          className="lp-block"
          data-motion
        >
          <div className="mx-auto grid max-w-[88rem] gap-8 px-5 pt-24 pb-14 sm:px-10 sm:pt-32 lg:grid-cols-2">
            <h2 id="providers-title" className="lp-heading" data-reveal>
              All of your AI spend, <em>in one place.</em>
            </h2>
            <p
              className="max-w-lg self-end text-lg leading-relaxed"
              data-reveal
            >
              OpenAI, Anthropic and Google Gemini through drop-in TypeScript and
              Python clients or OpenTelemetry, including streaming, batch and
              cached tokens. Other providers report through the HTTP API.
            </p>
          </div>
          <Marquee items={PROVIDERS} className="lp-marquee-giant" />
          <Marquee
            items={[...PROVIDERS].reverse()}
            className="lp-marquee-giant is-outline"
            reverse
          />
          <div className="h-16 sm:h-24" />
        </section>

        {/* How it works, with the real client code. */}
        <section
          id="how"
          aria-labelledby="how-title"
          className="lp-ink scroll-mt-16"
        >
          <div className="mx-auto grid max-w-[88rem] gap-16 px-5 py-28 sm:px-10 sm:py-40 lg:grid-cols-[1fr_1.1fr] lg:items-center">
            <div data-reveal>
              <p className="lp-label">How it works</p>
              <h2 id="how-title" className="lp-heading mt-6">
                A few lines of code to <em>your first number.</em>
              </h2>
              <ol className="mt-12 flex flex-col">
                {STEPS.map((step, index) => (
                  <li key={step.title} className="lp-step">
                    <span className="lp-step-number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3 className="text-lg font-semibold">{step.title}</h3>
                      <p className="mt-1 text-[var(--lp-paper-soft)]">
                        {step.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div data-reveal style={vars({ "--i": 1 })}>
              <div className="lp-code" data-tilt>
                <div className="lp-code-bar">
                  <span className="lp-code-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="font-mono">app.ts</span>
                </div>
                <pre className="overflow-x-auto p-6 font-mono text-[13px] leading-7 text-[var(--lp-paper-soft)]">
                  <code>
                    <span className="lp-code-key">import</span>
                    {" { createCostTracker } "}
                    <span className="lp-code-key">from</span>{" "}
                    <span className="lp-code-string">
                      &quot;./cost-tracker&quot;
                    </span>
                    ;{"\n\n"}
                    <span className="lp-code-key">const</span> tracker ={" "}
                    <span className="lp-code-call">createCostTracker</span>
                    {"({ baseUrl, apiKey });\n\n"}
                    <span className="lp-code-comment">
                      {
                        "// Same response back; usage is priced in the background.\n"
                      }
                    </span>
                    <span className="lp-code-key">const</span> reply ={" "}
                    <span className="lp-code-key">await</span> tracker.
                    <span className="lp-code-call">track</span>
                    {"(\n  openai.chat.completions."}
                    <span className="lp-code-call">create</span>
                    {"({ model: "}
                    <span className="lp-code-string">&quot;gpt-4.1&quot;</span>
                    {", messages }),\n  { metadata: { feature: "}
                    <span className="lp-code-string">
                      &quot;support-chat&quot;
                    </span>
                    {" } },\n);"}
                  </code>
                </pre>
                <div className="lp-code-foot">
                  {["TypeScript", "Python", "OpenTelemetry", "HTTP API"].map(
                    (name) => (
                      <span key={name}>{name}</span>
                    ),
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Why it can be trusted with money. */}
        <section
          id="trust"
          aria-labelledby="trust-title"
          className="lp-paper scroll-mt-16"
        >
          <div className="mx-auto max-w-[88rem] px-5 py-28 sm:px-10 sm:py-40">
            <div className="grid gap-8 lg:grid-cols-2">
              <h2 id="trust-title" className="lp-heading" data-reveal>
                Built to be trusted <em>with money.</em>
              </h2>
              <p
                className="max-w-lg self-end text-lg leading-relaxed text-[var(--lp-ink-soft)]"
                data-reveal
              >
                Runs on your infrastructure with Docker, or on Vercel with your
                own Postgres. Only token counts are sent, never prompts or
                responses. Roles, single sign-on and an audit log are included.
              </p>
            </div>
            <ul className="lp-trust mt-20">
              {TRUST.map((point, index) => (
                <li
                  key={point.label}
                  data-reveal
                  style={vars({ "--i": index })}
                >
                  <span className="lp-trust-figure">{point.figure}</span>
                  <span className="text-[var(--lp-ink-soft)]">
                    {point.label}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* The closing call to action, under the name, very large. */}
        <section className="lp-ink lp-closing">
          <div
            className="mx-auto flex max-w-[88rem] flex-col gap-10 px-5 pt-28 sm:px-10 sm:pt-40 lg:flex-row lg:items-end lg:justify-between"
            data-reveal
          >
            <h2 className="lp-heading max-w-3xl">
              {PRODUCT_SECONDARY_TAGLINE.split(". ").map((sentence, i, all) => (
                <span key={sentence} className="block">
                  {i < all.length - 1 ? `${sentence}.` : <em>{sentence}</em>}
                </span>
              ))}
            </h2>
            <div className="flex max-w-md flex-col gap-6">
              <p className="text-lg text-[var(--lp-paper-soft)]">
                {canSignUp
                  ? "Free and open source. Sign up for your own workspace in a minute, or run it on your own infrastructure."
                  : "Free and open source, to run on your own infrastructure."}
              </p>
              <Actions canSignUp={canSignUp} />
            </div>
          </div>
          <p className="lp-wordmark" aria-hidden="true" data-progress>
            {PRODUCT_NAME.split("").map((letter, i) => (
              <span key={`${i}-${letter}`} style={vars({ "--i": i })}>
                {letter}
              </span>
            ))}
          </p>
        </section>
      </main>

      <footer className="lp-footer theme-dark">
        <div className="mx-auto flex max-w-[88rem] flex-wrap items-center justify-between gap-4 px-5 py-8 sm:px-10">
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
