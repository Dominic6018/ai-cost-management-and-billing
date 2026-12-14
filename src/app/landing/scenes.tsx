import type { CSSProperties, ReactNode } from "react";

/*
 * The pictures beside each chapter. Markup and CSS only: each scene reads
 * --p, its scroll progress from 0 to 1 (set by LandingMotion, and 1 when
 * scripts are off or motion is reduced), and --tx/--ty, a small tilt
 * toward the pointer. All figures are illustrative.
 */

function vars(values: Record<string, string | number>) {
  return values as CSSProperties;
}

/** A frame that tilts toward the pointer and tracks its scroll progress. */
export function Scene({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <figure className="lp-scene" data-progress data-tilt>
      <div className="lp-scene-inner" aria-hidden="true">
        {children}
      </div>
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  );
}

const SLIPS = [
  {
    model: "gemini-2.5-flash",
    who: "doc-summary · Crest AI",
    tokens: "6,200 in · 540 out",
    cost: "$0.0032",
  },
  {
    model: "claude-sonnet-5-5",
    who: "research-agent · Beta Labs",
    tokens: "12,400 in · 2,050 out",
    cost: "$0.0680",
  },
  {
    model: "gpt-4.1",
    who: "support-chat · Acme Corp",
    tokens: "1,840 in · 312 out",
    cost: "$0.0062",
  },
];

/** Requests as receipts, a stack that opens out as it scrolls in. */
export function MeterScene() {
  return (
    <Scene label="Three requests, each with its model, feature, customer, tokens and exact cost.">
      <div className="lp-iso">
        {SLIPS.map((slip, i) => (
          <div key={slip.model} className="lp-slip" style={vars({ "--i": i })}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-mono text-[13px] font-medium">
                {slip.model}
              </span>
              <span className="font-mono text-[13px] text-[var(--lp-green-ink)]">
                {slip.cost}
              </span>
            </div>
            <div className="mt-2 flex justify-between gap-4 text-[11px] text-[var(--lp-ink-soft)]">
              <span>{slip.who}</span>
              <span className="font-mono">{slip.tokens}</span>
            </div>
          </div>
        ))}
        <div className="lp-slip-base" />
      </div>
    </Scene>
  );
}

// Each step's running total, against a $0.50 limit for the run.
const STEPS = [0.04, 0.09, 0.13, 0.19, 0.24, 0.31, 0.38, 0.45, 0.56];
const LIMIT = 0.5;
const TOP = 0.62;

/** An agent run climbing toward its limit and stopping short of it. */
export function LimitScene() {
  return (
    <Scene label="An agent run's spend rises step by step toward a $0.50 limit; the step that would cross it doesn't run.">
      <div className="lp-run">
        <div
          className="lp-run-limit"
          style={vars({ "--h": `${(LIMIT / TOP) * 100}%` })}
        >
          <span>Run limit $0.50</span>
        </div>
        {STEPS.map((total, i) => {
          const stopped = total > LIMIT;
          return (
            <div
              key={total}
              className={`lp-run-step ${stopped ? "is-stopped" : ""}`}
              style={vars({
                "--i": i,
                "--h": `${(total / TOP) * 100}%`,
              })}
            >
              <span className="lp-run-label">
                {stopped ? "not run" : `$${total.toFixed(2)}`}
              </span>
            </div>
          );
        })}
      </div>
      <p className="lp-run-note">
        Step 9 would cross the limit, so it never ran
      </p>
    </Scene>
  );
}

const LINES = [
  { item: "Growth plan, monthly fee", amount: "$49.00" },
  { item: "AI usage, 4.2M tokens, with markup", amount: "$186.40" },
  { item: "Included usage", amount: "−$20.00" },
  { item: "Prepaid credit", amount: "−$50.00" },
];

/** An invoice assembling itself, line by line. */
export function BillScene() {
  return (
    <Scene label="A draft invoice: a monthly fee, AI usage with markup, included usage and prepaid credit, totalling $165.40.">
      <div className="lp-invoice">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] tracking-[0.14em] text-[var(--lp-ink-soft)] uppercase">
              Invoice · November
            </p>
            <p className="mt-1 text-lg font-semibold">Acme Corp</p>
          </div>
          <span className="lp-chip">Draft in Stripe</span>
        </div>
        <ul className="mt-6">
          {LINES.map((line, i) => (
            <li
              key={line.item}
              className="lp-invoice-line"
              style={vars({ "--i": i })}
            >
              <span>{line.item}</span>
              <span className="font-mono">{line.amount}</span>
            </li>
          ))}
        </ul>
        <div className="lp-invoice-total">
          <span>Total</span>
          <span className="font-mono">$165.40</span>
        </div>
      </div>
      <div className="lp-invoice-shadow" />
    </Scene>
  );
}

const CUSTOMERS = [
  { name: "Acme Corp", revenue: 1280, cost: 318 },
  { name: "Beta Labs", revenue: 760, cost: 186 },
  { name: "Crest AI", revenue: 480, cost: 124 },
  { name: "Northwind", revenue: 220, cost: 264 },
];
const SCALE = 1280;

/** Revenue against cost for each customer, one of them under water. */
export function MarginScene() {
  return (
    <Scene label="Revenue and AI cost for four customers; Northwind costs more than it is billed.">
      <div className="lp-margins">
        {CUSTOMERS.map((customer, i) => {
          const flagged = customer.cost > customer.revenue;
          const margin = Math.round(
            ((customer.revenue - customer.cost) / customer.revenue) * 100,
          );
          return (
            <div
              key={customer.name}
              className={`lp-margin-row ${flagged ? "is-flagged" : ""}`}
              style={vars({ "--i": i })}
            >
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-medium">{customer.name}</span>
                <span className="font-mono text-xs">
                  {flagged ? "costs more than billed" : `${margin}% margin`}
                </span>
              </div>
              <div className="lp-margin-bars">
                <span
                  className="lp-margin-revenue"
                  style={vars({ "--w": customer.revenue / SCALE })}
                />
                <span
                  className="lp-margin-cost"
                  style={vars({ "--w": customer.cost / SCALE })}
                />
              </div>
            </div>
          );
        })}
        <div className="mt-5 flex gap-5 text-[11px] text-[var(--lp-ink-soft)]">
          <span className="flex items-center gap-1.5">
            <i className="lp-key lp-key-revenue" /> Revenue
          </span>
          <span className="flex items-center gap-1.5">
            <i className="lp-key lp-key-cost" /> AI cost
          </span>
        </div>
      </div>
    </Scene>
  );
}
