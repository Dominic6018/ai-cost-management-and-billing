import type { RunStopRow } from "@/db/run-stops";
import { resumeRunAction } from "./actions";

const REASONS: Record<string, string> = {
  run_budget: "Run budget used up",
  run_steps: "Step limit reached",
  run_duration: "Time limit reached",
};

const time = (date: Date) =>
  date.toISOString().replace("T", " ").slice(0, 16) + " UTC";

/** What the run had reached when it was stopped, in a line. */
function evidence(details: Record<string, unknown>): string {
  const parts: string[] = [];
  if (typeof details.steps === "number") {
    const of =
      typeof details.maxSteps === "number" ? ` of ${details.maxSteps}` : "";
    parts.push(`${details.steps} step${details.steps === 1 ? "" : "s"}${of}`);
  }
  if (typeof details.spentUsd === "string") {
    const held =
      typeof details.heldUsd === "string" && details.heldUsd !== "0.000000"
        ? `, $${details.heldUsd} held`
        : "";
    const of =
      typeof details.runBudgetUsd === "string"
        ? ` of $${details.runBudgetUsd}`
        : "";
    parts.push(`$${details.spentUsd} spent${held}${of}`);
  }
  if (typeof details.startedAt === "string") {
    parts.push(`started ${time(new Date(details.startedAt))}`);
  }
  return parts.join(" · ");
}

/**
 * Runs stopped by a run limit: why, what they had reached, and for admins
 * a way to let them go on.
 */
export function StoppedRuns({
  stops,
  canManage,
}: {
  stops: RunStopRow[];
  canManage: boolean;
}) {
  return (
    <section aria-labelledby="stopped-runs" className="flex flex-col gap-3">
      <h2 id="stopped-runs" className="text-lg font-semibold">
        Stopped runs
      </h2>
      <p className="max-w-3xl text-sm text-secondary">
        A run that reaches its run budget, step limit or time limit is stopped:
        every budget check and reservation for it is refused until it&apos;s
        resumed. Usage it already recorded stays. Resuming restarts its step
        count and clock; its spend still counts against the run budget.
      </p>
      {stops.length === 0 ? (
        <p className="text-secondary">No run has been stopped.</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Run
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Project
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Why
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Stopped
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  <span className="sr-only">Status</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {stops.map((stop) => (
                <tr
                  key={stop.id}
                  className="border-b border-line last:border-0"
                >
                  <td className="px-4 py-3 font-mono text-xs break-all">
                    {stop.runId}
                  </td>
                  <td className="px-4 py-3">{stop.projectName}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium">
                      {REASONS[stop.reason] ?? stop.reason}
                    </span>
                    <span className="block text-xs text-secondary">
                      {evidence(stop.details)}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                    {time(stop.stoppedAt)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {stop.resumedAt ? (
                      <span className="text-xs text-secondary">
                        Resumed {time(stop.resumedAt)} by {stop.resumedBy}
                      </span>
                    ) : canManage ? (
                      <form action={resumeRunAction}>
                        <input type="hidden" name="stopId" value={stop.id} />
                        <button
                          type="submit"
                          className="btn px-3 py-1 text-sm"
                          aria-label={`Resume run ${stop.runId}`}
                        >
                          Resume
                        </button>
                      </form>
                    ) : (
                      <span className="text-xs font-medium text-danger">
                        Stopped
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
