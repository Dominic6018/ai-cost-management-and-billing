import Link from "next/link";
import { REPOSITORY_URL } from "@/lib/product";

export interface GettingStartedProgress {
  /** The first project, if there is one, for a link to its keys. */
  firstProjectId: string | null;
  hasApiKey: boolean;
  hasUsage: boolean;
  canManageProjects: boolean;
  canManageKeys: boolean;
}

interface Step {
  title: string;
  body: string;
  done: boolean;
  action: { href: string; label: string; external?: boolean } | null;
}

function steps(progress: GettingStartedProgress): Step[] {
  const { firstProjectId, hasApiKey, hasUsage } = progress;
  return [
    {
      title: "Create a project",
      body: "One per app or environment. Each gets its own API keys and an optional monthly budget.",
      done: firstProjectId !== null,
      action: progress.canManageProjects
        ? { href: "/projects/new", label: "New project" }
        : null,
    },
    {
      title: "Create an API key",
      body: "Your app uses it to report usage. It's shown once, so keep it somewhere safe.",
      done: hasApiKey,
      action:
        firstProjectId && progress.canManageKeys
          ? { href: `/projects/${firstProjectId}/keys`, label: "Create a key" }
          : null,
    },
    {
      title: "Send your first usage",
      body: "Wrap your OpenAI, Anthropic or Gemini calls with a client, or post token counts to POST /api/usage. Spend appears here within seconds.",
      done: hasUsage,
      action: {
        href: `${REPOSITORY_URL}/blob/main/docs/QUICKSTART.md`,
        label: "Read the quickstart",
        external: true,
      },
    },
  ];
}

function Check({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex size-7 shrink-0 items-center justify-center rounded-full border text-sm ${
        done
          ? "border-accent bg-accent text-white"
          : "border-line-strong bg-card text-secondary"
      }`}
    >
      {done ? (
        <svg viewBox="0 0 16 16" className="size-3.5" fill="none">
          <path
            d="M3 8.5l3 3 7-7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </span>
  );
}

/**
 * Shown until the organization records its first usage: the three steps
 * from a new account to real numbers, each ticked off as it's done.
 */
export function GettingStarted(progress: GettingStartedProgress) {
  const list = steps(progress);
  const done = list.filter((step) => step.done).length;
  // The first step not yet done is the one to do next.
  const next = list.findIndex((step) => !step.done);

  return (
    <section
      aria-labelledby="getting-started"
      className="card flex flex-col gap-5 p-6"
      data-tour="getting-started"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="getting-started" className="section-title">
            Get started
          </h2>
          <p className="text-sm text-secondary">
            Three steps from a new account to your first AI cost numbers.
          </p>
        </div>
        <p className="text-sm text-secondary" data-progress={done}>
          {done} of {list.length} done
        </p>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-subtle"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width]"
          style={{ width: `${(done / list.length) * 100}%` }}
        />
      </div>
      <ol className="flex flex-col gap-3">
        {list.map((step, index) => (
          <li
            key={step.title}
            className={`flex items-start gap-4 rounded-xl border p-4 ${
              index === next ? "border-accent bg-accent-soft/40" : "border-line"
            }`}
            data-done={step.done}
          >
            <Check done={step.done} />
            <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-start">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p
                  className={`font-medium ${step.done ? "text-secondary line-through" : ""}`}
                >
                  {index + 1}. {step.title}
                </p>
                <p className="text-sm text-secondary">{step.body}</p>
              </div>
              {!step.done &&
                step.action &&
                (step.action.external ? (
                  <a
                    href={step.action.href}
                    target="_blank"
                    rel="noreferrer"
                    className={`btn ${index === next ? "btn-primary" : "btn-secondary"} self-start px-3 py-1.5 text-sm`}
                  >
                    {step.action.label}
                  </a>
                ) : (
                  <Link
                    href={step.action.href}
                    className={`btn ${index === next ? "btn-primary" : "btn-secondary"} self-start px-3 py-1.5 text-sm`}
                  >
                    {step.action.label}
                  </Link>
                ))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
