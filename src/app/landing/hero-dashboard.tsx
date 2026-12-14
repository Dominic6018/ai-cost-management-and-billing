"use client";

import { useEffect, useRef, useState } from "react";

/** Requests the feed cycles through: illustrative, not anyone's data. */
const POOL: Omit<Row, "id">[] = [
  {
    model: "gpt-4.1",
    feature: "support-chat",
    customer: "Acme Corp",
    cost: 0.0042,
  },
  {
    model: "claude-sonnet-5-5",
    feature: "research-agent",
    customer: "Beta Labs",
    cost: 0.0187,
  },
  {
    model: "gemini-2.5-flash",
    feature: "doc-summary",
    customer: "Crest AI",
    cost: 0.0009,
  },
  {
    model: "gpt-4.1-mini",
    feature: "triage",
    customer: "Acme Corp",
    cost: 0.0006,
  },
  {
    model: "claude-haiku-5-5",
    feature: "chat-agent",
    customer: "Northwind",
    cost: 0.0021,
  },
  {
    model: "gemini-2.5-pro",
    feature: "code-review",
    customer: "Beta Labs",
    cost: 0.0312,
  },
];

interface Row {
  id: number;
  model: string;
  feature: string;
  customer: string;
  cost: number;
}

const INITIAL_ROWS: Row[] = [0, 1, 2, 3].map((i) => ({ ...POOL[i], id: i }));

// Thirty days of revenue and AI cost, as fractions of the chart's height.
const DAYS = Array.from({ length: 30 }, (_, i) => {
  const trend = 0.32 + i * 0.016;
  const wave = Math.sin(i * 0.9) * 0.08 + Math.sin(i * 0.37) * 0.06;
  const revenue = Math.min(0.96, trend + wave + 0.1);
  return { revenue, cost: revenue * (0.26 + Math.cos(i * 0.7) * 0.03) };
});

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const usdFine = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 4,
});

const BASE_COST = 842.37;
const BASE_TOKENS = 12_840_000;

/**
 * A slice of the dashboard on the landing page: totals, thirty days of
 * revenue against AI cost, and requests arriving, each priced. It tilts a
 * little toward the pointer and only runs while it's on screen.
 */
export function HeroDashboard() {
  const [rows, setRows] = useState<Row[]>(INITIAL_ROWS);
  const [spent, setSpent] = useState(0);
  const [tokens, setTokens] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  // New requests arrive while the dashboard is visible.
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = false;
    let timer = 0;
    let next = INITIAL_ROWS.length;
    const tick = () => {
      if (visible && !document.hidden) {
        const pick = POOL[Math.floor(Math.random() * POOL.length)];
        const cost = +(pick.cost * (0.6 + Math.random() * 0.9)).toFixed(4);
        setRows((current) =>
          [{ ...pick, cost, id: next++ }, ...current].slice(0, 4),
        );
        setSpent((value) => value + cost);
        setTokens((value) => value + 400 + Math.floor(Math.random() * 3200));
      }
      timer = window.setTimeout(tick, 1500 + Math.random() * 900);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    observer.observe(element);
    timer = window.setTimeout(tick, 1400);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  // A gentle tilt toward the pointer, on devices that have one.
  useEffect(() => {
    const element = ref.current;
    const stage = element?.closest("section");
    if (!element || !stage) return;
    const fine = window.matchMedia("(pointer: fine)").matches;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (!fine || reduced) return;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const rect = stage.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        element.style.setProperty("--rx", `${(x * 6).toFixed(2)}deg`);
        element.style.setProperty("--ry", `${(-y * 4).toFixed(2)}deg`);
      });
    };
    const onLeave = () => {
      element.style.setProperty("--rx", "0deg");
      element.style.setProperty("--ry", "0deg");
    };
    stage.addEventListener("pointermove", onMove, { passive: true });
    stage.addEventListener("pointerleave", onLeave);
    return () => {
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
    };
  }, []);

  const cost = BASE_COST + spent;
  const revenue = 3420;
  const margin = ((revenue - cost) / revenue) * 100;

  return (
    <div className="lp-tilt" aria-hidden="true">
      <div ref={ref} className="lp-tilt-inner">
        <div className="lp-float">
          <div className="lp-window theme-dark overflow-hidden rounded-2xl bg-card text-left">
            <div className="flex items-center gap-3 border-b border-line px-4 py-3">
              <span className="flex gap-1.5">
                <span className="size-2.5 rounded-full bg-line-strong" />
                <span className="size-2.5 rounded-full bg-line-strong" />
                <span className="size-2.5 rounded-full bg-line-strong" />
              </span>
              <span className="text-xs text-secondary">
                Spend overview · Last 30 days
              </span>
              <span className="ml-auto flex items-center gap-2 text-xs text-accent-strong">
                <span className="lp-pulse-dot size-2 rounded-full bg-accent" />
                Live
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
              {[
                { label: "AI cost", value: usd.format(cost), tone: "" },
                { label: "Revenue", value: usd.format(revenue), tone: "" },
                {
                  label: "Gross margin",
                  value: `${margin.toFixed(1)}%`,
                  tone: "text-accent-strong",
                },
                {
                  label: "Tokens",
                  value: `${((BASE_TOKENS + tokens) / 1e6).toFixed(2)}M`,
                  tone: "",
                },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="rounded-xl border border-line bg-subtle px-3 py-2.5"
                >
                  <p className="text-[11px] text-muted">{kpi.label}</p>
                  <p
                    className={`mt-0.5 font-semibold tabular-nums sm:text-lg ${kpi.tone}`}
                  >
                    {kpi.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid gap-3 px-4 pb-4 lg:grid-cols-[1.5fr_1fr]">
              <div className="rounded-xl border border-line p-3">
                <div className="flex items-center justify-between text-[11px] text-secondary">
                  <span className="font-medium text-foreground">
                    Revenue vs. AI cost
                  </span>
                  <span className="flex gap-3">
                    <span className="flex items-center gap-1">
                      <span className="size-2 rounded-full bg-accent" />
                      Revenue
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2 rounded-full bg-cost" />
                      AI cost
                    </span>
                  </span>
                </div>
                <div className="mt-3 flex h-28 items-end gap-[3px] sm:h-36">
                  {DAYS.map((day, i) => (
                    <div
                      key={i}
                      className="relative flex h-full flex-1 items-end"
                    >
                      <div
                        className="lp-bar w-full rounded-t-[2px] bg-accent/85"
                        style={
                          {
                            height: `${day.revenue * 100}%`,
                            "--i": i,
                          } as React.CSSProperties
                        }
                      />
                      <div
                        className="lp-bar absolute inset-x-0 bottom-0 rounded-t-[2px] bg-cost"
                        style={
                          {
                            height: `${day.cost * 100}%`,
                            "--i": i + 4,
                          } as React.CSSProperties
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col rounded-xl border border-line p-3">
                <p className="text-[11px] font-medium">Requests, priced</p>
                <ul className="mt-2 flex flex-col overflow-hidden">
                  {rows.map((row) => (
                    <li
                      key={row.id}
                      className="lp-row-in flex items-center justify-between gap-2 border-b border-line py-1.5 text-[11px] last:border-0"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-mono text-foreground">
                          {row.model}
                        </span>
                        <span className="block truncate text-muted">
                          {row.feature} · {row.customer}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-accent-strong">
                        {usdFine.format(row.cost)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-2">
                  <div className="flex justify-between text-[11px] text-secondary">
                    <span>Monthly budget</span>
                    <span className="tabular-nums">
                      {Math.min(99, (cost / 1000) * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle">
                    <div
                      className="h-full rounded-full bg-accent transition-[width] duration-700"
                      style={{ width: `${Math.min(99, (cost / 1000) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
