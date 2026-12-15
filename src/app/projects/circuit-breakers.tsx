import type { BreakerRow } from "@/db/circuit-breakers";
import { resetBreakerAction } from "./actions";

const REASONS: Record<string, string> = {
  window_spend: "Spend in the window",
  window_requests: "Reservations in the window",
  step_cost: "One step's cost",
};

const STATES: Record<string, string> = {
  open: "Open",
  half_open: "Probing",
  closed: "Closed",
};

const time = (date: Date) =>
  date.toISOString().replace("T", " ").slice(0, 16) + " UTC";

function scopeLabel(breaker: BreakerRow): string {
  if (breaker.scope === "project") return "Whole project";
  return `${breaker.scope === "run" ? "Run" : "Customer"} ${breaker.scopeKey}`;
}

/** What it saw when it last tripped, against its limits, in a line. */
function evidence(e: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof e.windowSpendUsd === "string") {
    const max =
      typeof e.maxWindowSpendUsd === "string"
        ? ` (limit $${e.maxWindowSpendUsd})`
        : "";
    parts.push(`$${e.windowSpendUsd} in ${e.windowSeconds}s${max}`);
  }
  if (typeof e.windowRequests === "number") {
    const max =
      typeof e.maxWindowRequests === "number"
        ? ` (limit ${e.maxWindowRequests})`
        : "";
    parts.push(`${e.windowRequests} reservations${max}`);
  }
  if (typeof e.estimateUsd === "string") {
    const max =
      typeof e.maxStepUsd === "string" ? ` (limit $${e.maxStepUsd})` : "";
    parts.push(`step of $${e.estimateUsd}${max}`);
  }
  return parts.join(" · ");
}

/**
 * Circuit breakers that have tripped: where, why, and for admins a way
 * to close one by hand.
 */
export function CircuitBreakers({
  breakers,
  canManage,
}: {
  breakers: BreakerRow[];
  canManage: boolean;
}) {
  if (breakers.length === 0) return null;
  return (
    <section aria-labelledby="breakers" className="flex flex-col gap-3">
      <h2 id="breakers" className="text-lg font-semibold">
        Circuit breakers
      </h2>
      <p className="max-w-3xl text-sm text-secondary">
        Scopes whose spending ran away. An open breaker in enforce mode refuses
        that scope&apos;s reservations until its cooldown ends, then lets one
        probe through; in monitor mode it only records. Reset one that tripped
        by mistake, or once the cause is fixed: its window starts again from
        zero, while budgets still count everything. Each project&apos;s limits
        are on its edit page.
      </p>
      <div className="card overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">
                Scope
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Project
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Why
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                Last opened
              </th>
              <th scope="col" className="px-4 py-3 font-medium">
                State
              </th>
            </tr>
          </thead>
          <tbody>
            {breakers.map((breaker) => (
              <tr
                key={breaker.id}
                className="border-b border-line last:border-0"
              >
                <td className="px-4 py-3 break-all">{scopeLabel(breaker)}</td>
                <td className="px-4 py-3">{breaker.projectName}</td>
                <td className="px-4 py-3">
                  <span className="font-medium">
                    {breaker.reasons.map((r) => REASONS[r] ?? r).join(", ")}
                  </span>
                  <span className="block text-xs text-secondary">
                    {evidence(breaker.evidence)}
                    {breaker.mode === "monitor" ? " · monitor only" : ""}
                    {breaker.trips > 1
                      ? ` · tripped ${breaker.trips} times`
                      : ""}
                  </span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                  {time(breaker.openedAt)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <span
                    className={
                      breaker.state === "closed"
                        ? "text-secondary"
                        : "font-medium text-danger"
                    }
                  >
                    {STATES[breaker.state] ?? breaker.state}
                  </span>
                  {breaker.state === "open" && breaker.retryAt && (
                    <span className="block text-xs text-secondary">
                      until {time(breaker.retryAt)}
                    </span>
                  )}
                  {breaker.state !== "closed" && canManage && (
                    <form action={resetBreakerAction} className="mt-1">
                      <input
                        type="hidden"
                        name="breakerId"
                        value={breaker.id}
                      />
                      <button
                        type="submit"
                        className="btn px-3 py-1 text-sm"
                        aria-label={`Reset the circuit breaker for ${scopeLabel(breaker)}`}
                      >
                        Reset
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
