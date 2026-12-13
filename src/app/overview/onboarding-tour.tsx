"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { PRODUCT_NAME } from "@/lib/product";

/** Set once the tour is finished or skipped, so it starts by itself once. */
export const TOUR_STORAGE_KEY = "metervanta:tour";

interface TourStep {
  /** The `data-tour` value of the element to highlight; none centers it. */
  target?: string;
  /** Left out when its element isn't on the page, rather than centered. */
  optional?: boolean;
  title: string;
  body: string;
}

// Each claim here is something the product does today; keep it that way.
const STEPS: TourStep[] = [
  {
    title: `Welcome to ${PRODUCT_NAME}`,
    body: "It shows what every AI API call costs, keeps your spend within budget, and turns usage into revenue by billing your customers for it. Here's a one-minute look around.",
  },
  {
    target: "getting-started",
    optional: true,
    title: "Start here",
    body: "Three steps get your first numbers in: create a project, create an API key for it, then send usage from your app. Each one ticks off as you go.",
  },
  {
    target: "spend-totals",
    title: "Your spend at a glance",
    body: "Today, this month and the last 30 days, plus a month-end forecast once there's a week of usage to go on.",
  },
  {
    target: "nav-budgets",
    title: "Projects and budgets",
    body: "Each app or environment is a project, with its own API keys and an optional monthly budget that alerts you by email, Slack or webhook before you go over.",
  },
  {
    target: "nav-usage",
    title: "Every request, priced",
    body: "Browse individual requests and watch spend over time, broken down by model, customer, feature and agent run.",
  },
  {
    target: "nav-customers",
    title: "Bill for AI usage",
    body: "Set up plans with a monthly fee, included usage and a markup, charge customers for what they used, and see which ones earn more than they cost.",
  },
  {
    target: "nav-integrations",
    title: "Check the pipeline",
    body: "Ingestion health shows whether usage is arriving and what couldn't be priced, so the numbers stay trustworthy.",
  },
  {
    target: "tour-button",
    title: "You're all set",
    body: "Replay this tour any time from here.",
  },
];

const PAD = 8;
const GAP = 14;
const CARD_WIDTH = 340;
const MARGIN = 16;

interface Layout {
  spot: { top: number; left: number; width: number; height: number } | null;
  card: { top: number; left: number };
}

function targetOf(step: TourStep): HTMLElement | null {
  if (!step.target) return null;
  const element = document.querySelector<HTMLElement>(
    `[data-tour="${step.target}"]`,
  );
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  // Hidden, such as the sidebar folded away on a small screen.
  return rect.width > 0 && rect.height > 0 ? element : null;
}

function place(target: HTMLElement | null, cardHeight: number): Layout {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_WIDTH, vw - 2 * MARGIN);
  const clamp = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(value, Math.max(min, max)));
  if (!target) {
    return {
      spot: null,
      card: { top: (vh - cardHeight) / 2, left: (vw - width) / 2 },
    };
  }
  const r = target.getBoundingClientRect();
  const spot = {
    top: r.top - PAD,
    left: r.left - PAD,
    width: r.width + 2 * PAD,
    height: r.height + 2 * PAD,
  };
  const right = spot.left + spot.width + GAP;
  // Beside narrow things like sidebar links; otherwise below or above.
  if (r.width < vw * 0.4 && right + width + MARGIN <= vw) {
    return {
      spot,
      card: {
        top: clamp(
          r.top + r.height / 2 - cardHeight / 2,
          MARGIN,
          vh - cardHeight - MARGIN,
        ),
        left: right,
      },
    };
  }
  const below = spot.top + spot.height + GAP;
  const top =
    below + cardHeight + MARGIN <= vh
      ? below
      : spot.top - GAP - cardHeight >= MARGIN
        ? spot.top - GAP - cardHeight
        : clamp(below, MARGIN, vh - cardHeight - MARGIN);
  return {
    spot,
    card: { top, left: clamp(r.left, MARGIN, vw - width - MARGIN) },
  };
}

/**
 * A short guided tour of the dashboard: each step dims the page, rings
 * the part it's about with a pulse, and explains it in a card with a
 * "Got it" button. It starts by itself for a new account and once for
 * everyone else, and the button beside it replays it.
 */
export function OnboardingTour({ welcome = false }: { welcome?: boolean }) {
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const [layout, setLayout] = useState<Layout | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const gotItRef = useRef<HTMLButtonElement>(null);

  const start = useCallback(() => {
    setSteps(STEPS.filter((step) => !step.optional || targetOf(step)));
    setIndex(0);
  }, []);

  const finish = useCallback(() => {
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, "done");
    } catch {
      // Private browsing can refuse storage; the tour just comes back.
    }
    setSteps(null);
    setLayout(null);
    const url = new URL(window.location.href);
    if (url.searchParams.has("welcome") || url.searchParams.has("tour")) {
      url.searchParams.delete("welcome");
      url.searchParams.delete("tour");
      window.history.replaceState(null, "", url);
    }
  }, []);

  // Start by itself for a new account, or for anyone who hasn't seen it.
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(TOUR_STORAGE_KEY) === "done";
    } catch {
      seen = false;
    }
    const asked = new URLSearchParams(window.location.search).has("tour");
    if (welcome || asked || !seen) {
      const timer = window.setTimeout(start, 400);
      return () => window.clearTimeout(timer);
    }
  }, [welcome, start]);

  const step = steps?.[index];

  const measure = useCallback(() => {
    if (!step) return;
    const height = cardRef.current?.offsetHeight ?? 200;
    setLayout(place(targetOf(step), height));
  }, [step]);

  // Bring the step's element into view, then place the ring and card.
  useLayoutEffect(() => {
    if (!step) return;
    const target = targetOf(step);
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    target?.scrollIntoView({
      block: "center",
      behavior: reduced ? "auto" : "smooth",
    });
    measure();
    // Once more after the scroll settles and the card has its height.
    const timer = window.setTimeout(measure, reduced ? 0 : 350);
    return () => window.clearTimeout(timer);
  }, [step, measure]);

  useEffect(() => {
    if (!step) return;
    gotItRef.current?.focus({ preventScroll: true });
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step, measure]);

  const next = useCallback(() => {
    if (!steps) return;
    if (index + 1 >= steps.length) finish();
    else setIndex(index + 1);
  }, [steps, index, finish]);

  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (!step) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
      else if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") back();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, next, back, finish]);

  const last = steps ? index === steps.length - 1 : false;

  return (
    <>
      <button
        type="button"
        onClick={start}
        className="btn btn-secondary px-3 py-1.5 text-sm"
        data-tour="tour-button"
      >
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        >
          <circle cx="10" cy="10" r="7.5" />
          <path d="M8 7.8a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.6M10 13.6v.1" />
        </svg>
        Take the tour
      </button>

      {step && (
        <div className="tour-root" data-testid="onboarding-tour">
          {layout?.spot ? (
            <div
              aria-hidden="true"
              className="tour-spotlight"
              style={layout.spot}
            />
          ) : (
            <div aria-hidden="true" className="tour-backdrop" />
          )}
          <div
            ref={cardRef}
            role="dialog"
            aria-modal="false"
            aria-labelledby="tour-title"
            aria-describedby="tour-body"
            className="tour-card card flex flex-col gap-3 p-5"
            style={{
              width: `min(${CARD_WIDTH}px, calc(100vw - ${2 * MARGIN}px))`,
              top: layout?.card.top ?? -9999,
              left: layout?.card.left ?? -9999,
            }}
            key={index}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="badge badge-accent">
                {index + 1} of {steps!.length}
              </span>
              <button
                type="button"
                onClick={finish}
                className="text-xs text-secondary hover:text-foreground"
              >
                Skip tour
              </button>
            </div>
            <h2 id="tour-title" className="text-base font-semibold">
              {step.title}
            </h2>
            <p id="tour-body" className="text-sm text-secondary">
              {step.body}
            </p>
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="flex gap-1" aria-hidden="true">
                {steps!.map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all ${
                      i === index ? "w-4 bg-accent" : "w-1.5 bg-line-strong"
                    }`}
                  />
                ))}
              </span>
              <span className="flex gap-2">
                {index > 0 && (
                  <button
                    type="button"
                    onClick={back}
                    className="btn btn-secondary px-3 py-1.5 text-sm"
                  >
                    Back
                  </button>
                )}
                <button
                  ref={gotItRef}
                  type="button"
                  onClick={next}
                  className="btn btn-primary px-3 py-1.5 text-sm"
                >
                  {last ? "Got it, let's start" : "Got it"}
                </button>
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
