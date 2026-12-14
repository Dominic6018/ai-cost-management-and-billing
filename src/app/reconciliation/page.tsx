import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import {
  getReconciliation,
  listReconciliations,
} from "@/db/reconciliation-runs";
import type { ReconciliationLine, ReconciliationRun } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { toMicros } from "@/lib/budget";
import {
  formatMicros,
  SETTLE_HOURS,
  type LineStatus,
  type ReconciledProvider,
} from "@/lib/reconcile";

export const metadata: Metadata = {
  title: "Provider bills",
};

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PROVIDER_NAMES: Record<ReconciledProvider, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google Cloud",
};

const STATUS: Record<LineStatus, { label: string; badge: string }> = {
  matched: { label: "Matches", badge: "badge-accent" },
  different: { label: "Different", badge: "badge-danger" },
  pending: { label: "Still reporting", badge: "badge-warning" },
  unsupported: { label: "Not tracked", badge: "badge-neutral" },
};

const utcTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Exact, and signed: a difference is negative when usage was missed. */
const usd = (amount: string) =>
  formatMicros(
    amount.startsWith("-") ? -toMicros(amount.slice(1)) : toMicros(amount),
  );

/** "2026-12-01 to 2026-12-14": the stored end is exclusive. */
function period(run: ReconciliationRun): string {
  const last = new Date(Date.parse(`${run.periodTo}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  return last === run.periodFrom
    ? run.periodFrom
    : `${run.periodFrom} to ${last}`;
}

function Status({ status }: { status: LineStatus }) {
  return (
    <span className={`badge ${STATUS[status].badge}`}>
      {STATUS[status].label}
    </span>
  );
}

const cell = "px-4 py-3";
const num = `${cell} text-right whitespace-nowrap tabular-nums`;

export default async function ReconciliationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission(
    "reconciliation:read",
    "/reconciliation",
  );
  const selected = (await searchParams).run;
  const [runs, detail] = await Promise.all([
    listReconciliations(db),
    typeof selected === "string" && UUID.test(selected)
      ? getReconciliation(db, selected)
      : Promise.resolve(null),
  ]);

  return (
    <DashboardShell user={user} current="/reconciliation">
      <div className="flex flex-col gap-1">
        <h1 className="page-title">Provider bills</h1>
      </div>
      <p className="max-w-3xl text-sm text-secondary">
        What each provider billed compared with the cost recorded here, per UTC
        day, across every organization: provider accounts cover the whole
        install. Difference is recorded minus billed, so a negative amount means
        usage was missed. Providers finish reporting a day late, so days within{" "}
        {SETTLE_HOURS.anthropic} hours (Anthropic, OpenAI) or{" "}
        {SETTLE_HOURS.google} hours (Google Cloud) of ending are shown as still
        reporting, not as different. Nothing here changes recorded usage.
      </p>

      {runs.length === 0 ? (
        <div className="card flex flex-col gap-2 p-5 text-sm">
          <p>No reconciliations yet.</p>
          <p className="text-secondary">
            Run{" "}
            <code>
              npm run reconcile -- --provider anthropic --from 2026-12-01
            </code>{" "}
            with an Admin key in <code>ANTHROPIC_ADMIN_KEY</code> (or{" "}
            <code>--provider openai</code> with <code>OPENAI_ADMIN_KEY</code>).
            Each run is stored here; running the same period again replaces it.
          </p>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className={`${cell} font-medium`}>
                  Provider
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  Period (UTC)
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  Result
                </th>
                <th scope="col" className={`${num} font-medium`}>
                  Billed
                </th>
                <th scope="col" className={`${num} font-medium`}>
                  Recorded
                </th>
                <th scope="col" className={`${num} font-medium`}>
                  Difference
                </th>
                <th
                  scope="col"
                  className={`${num} font-medium`}
                  title="Billed costs this tracker doesn't record, such as code execution"
                >
                  Not tracked
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  Run
                </th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => {
                const diff =
                  toMicros(run.recordedUsd) - toMicros(run.billedUsd);
                return (
                  <tr
                    key={run.id}
                    className={`border-b border-line last:border-0 ${
                      detail?.run.id === run.id ? "bg-subtle" : ""
                    }`}
                  >
                    <td className={cell}>
                      <Link
                        href={`/reconciliation?run=${run.id}`}
                        className="underline"
                      >
                        {PROVIDER_NAMES[run.provider]}
                      </Link>
                    </td>
                    <td className={`${cell} whitespace-nowrap tabular-nums`}>
                      {period(run)}
                    </td>
                    <td className={cell}>
                      <Status status={run.status} />
                    </td>
                    <td className={num}>{usd(run.billedUsd)}</td>
                    <td className={num}>{usd(run.recordedUsd)}</td>
                    <td
                      className={`${num} ${
                        run.status === "different"
                          ? "font-medium text-danger"
                          : ""
                      }`}
                    >
                      {formatMicros(diff)}
                    </td>
                    <td className={num}>
                      {toMicros(run.unsupportedUsd) === 0n
                        ? "—"
                        : usd(run.unsupportedUsd)}
                    </td>
                    <td className={`${cell} whitespace-nowrap text-secondary`}>
                      {utcTime.format(run.ranAt)} UTC
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {detail && <Lines run={detail.run} lines={detail.lines} />}
      {typeof selected === "string" && !detail && (
        <p className="text-secondary">That reconciliation no longer exists.</p>
      )}
    </DashboardShell>
  );
}

function Lines({
  run,
  lines,
}: {
  run: ReconciliationRun;
  lines: ReconciliationLine[];
}) {
  return (
    <section aria-labelledby="lines-heading" className="flex flex-col gap-3">
      <h2 id="lines-heading" className="text-lg font-semibold">
        {PROVIDER_NAMES[run.provider]}, {period(run)}
      </h2>
      <p className="max-w-3xl text-sm text-secondary">
        Different means more than {Number(run.tolerancePercent)}% of the billed
        amount and at least $0.01.{" "}
        {run.provider === "anthropic"
          ? "Anthropic bills per model; web search is compared over the whole period."
          : `${PROVIDER_NAMES[run.provider]}'s bill has no model field, so each day is compared across all models.`}{" "}
        Read from{" "}
        {run.source === "api" ? "the provider's API" : "a saved report"}.
      </p>
      {lines.length === 0 ? (
        <p className="text-secondary">
          Nothing billed or recorded in this period.
        </p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className={`${cell} font-medium`}>
                  Day
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  Model or cost
                </th>
                <th scope="col" className={`${cell} font-medium`}>
                  Result
                </th>
                <th scope="col" className={`${num} font-medium`}>
                  Billed
                </th>
                <th scope="col" className={`${num} font-medium`}>
                  Recorded
                </th>
                <th scope="col" className={`${num} font-medium`}>
                  Difference
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr
                  key={line.id}
                  className="border-b border-line last:border-0"
                >
                  <td className={`${cell} whitespace-nowrap tabular-nums`}>
                    {line.day ?? "Whole period"}
                  </td>
                  <td className={cell}>{line.model}</td>
                  <td className={cell}>
                    <Status status={line.status} />
                  </td>
                  <td className={num}>{usd(line.billedUsd)}</td>
                  <td className={num}>
                    {line.kind === "other" ? "—" : usd(line.recordedUsd)}
                  </td>
                  <td
                    className={`${num} ${
                      line.status === "different"
                        ? "font-medium text-danger"
                        : ""
                    }`}
                  >
                    {line.kind === "other" ? "—" : usd(line.diffUsd)}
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
