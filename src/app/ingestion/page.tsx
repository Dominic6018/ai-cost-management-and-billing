import type { Metadata } from "next";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { getIngestionHealth } from "@/db/ingestion-health";
import {
  getReservationHealth,
  needsAttention,
  type ReservationHealthRow,
} from "@/db/reservation-health";
import { organizationScope } from "@/db/scope";
import { requireUser } from "@/lib/auth";
import { formatMicrosUsd, toMicros } from "@/lib/budget";
import { formatUsd } from "@/lib/cost";

export const metadata: Metadata = {
  title: "Ingestion",
};

export const dynamic = "force-dynamic";

const DAYS = 7;

const COLUMNS = [
  { key: "stored", label: "Stored", hint: "New events with a price" },
  {
    key: "unpriced",
    label: "Unpriced",
    hint: "New events waiting for a price",
  },
  {
    key: "replayed",
    label: "Replayed",
    hint: "Retries that returned the stored event",
  },
  {
    key: "conflict",
    label: "Conflicts",
    hint: "A request id reused for different usage",
  },
  {
    key: "invalid",
    label: "Invalid",
    hint: "Bodies or spans that failed validation",
  },
] as const;

const count = (n: number) => (n === 0 ? "—" : n.toLocaleString("en-US"));

/** Days of budget holds shown. */
const HOLD_DAYS = 30;

const money = (n: number, usd: string) =>
  n === 0 ? "—" : `${count(n)} · ${formatMicrosUsd(toMicros(usd), formatUsd)}`;

const HOLD_COLUMNS: {
  label: string;
  hint: string;
  cell: (row: ReservationHealthRow) => string;
  warn: (row: ReservationHealthRow) => boolean;
}[] = [
  {
    label: "Holds",
    hint: "Reservations made in the period",
    cell: (row) => count(row.holds),
    warn: () => false,
  },
  {
    label: "Lapsed",
    hint: "Expired without being settled or released. The step may still have spent: send its usage with the reservationId, or release it",
    cell: (row) => money(row.lapsed, row.lapsedUsd),
    warn: (row) => row.lapsed > 0,
  },
  {
    label: "Awaiting price",
    hint: "Settled by usage with no price yet. Still counted at the amount held until the usage is priced",
    cell: (row) => money(row.awaitingPrice, row.awaitingPriceUsd),
    warn: (row) => row.awaitingPrice > 0,
  },
  {
    label: "Over estimate",
    hint: "Settled by usage that cost more than was held, and by how much in total",
    cell: (row) => money(row.overruns, row.overrunUsd),
    warn: (row) => row.overruns > 0,
  },
  {
    label: "Ended late",
    hint: "Settled or released after their expiry: the step outlived its hold",
    cell: (row) => count(row.endedLate),
    warn: (row) => row.endedLate > 0,
  },
];

export default async function IngestionPage() {
  const user = await requireUser("/ingestion");
  const now = new Date();
  const [rows, holds] = await Promise.all([
    getIngestionHealth(db, organizationScope(user), DAYS, now),
    getReservationHealth(
      db,
      organizationScope(user),
      new Date(now.getTime() - HOLD_DAYS * 86_400_000),
      now,
    ),
  ]);
  const holdRows = holds.filter(needsAttention);

  return (
    <DashboardShell user={user} current="/ingestion">
      <div className="flex flex-col gap-1">
        <h1 className="page-title">Ingestion</h1>
      </div>
      <p className="max-w-3xl text-sm text-secondary">
        What each project sent through <code>POST /api/usage</code> and
        OpenTelemetry over the last {DAYS} days (UTC), by outcome. Conflicts and
        invalid requests mean usage that wasn&apos;t stored; unpriced events are
        stored but in no total until their price is added. Requests with an
        unknown key aren&apos;t counted here.
      </p>
      {rows.length === 0 ? (
        <p className="text-secondary">Nothing received in this period.</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Day
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Project
                </th>
                {COLUMNS.map((c) => (
                  <th
                    key={c.key}
                    scope="col"
                    title={c.hint}
                    className="px-4 py-3 text-right font-medium"
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={`${row.day}|${row.projectId}`}
                  className="border-b border-line last:border-0"
                >
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                    {row.day}
                  </td>
                  <td className="px-4 py-3">{row.projectName}</td>
                  {COLUMNS.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-3 text-right tabular-nums ${
                        (c.key === "conflict" || c.key === "invalid") &&
                        row[c.key] > 0
                          ? "font-medium text-danger "
                          : ""
                      }`}
                    >
                      {count(row[c.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section aria-labelledby="holds-heading" className="flex flex-col gap-3">
        <h2 id="holds-heading" className="text-lg font-semibold">
          Budget holds
        </h2>
        <p className="max-w-3xl text-sm text-secondary">
          Reservations from <code>POST /api/budget/reserve</code> in the last{" "}
          {HOLD_DAYS} days that didn&apos;t go to plan. A budget only holds for
          steps that reserve first, within the estimate they give: these are the
          cases where it may not have.
        </p>
        {holdRows.length === 0 ? (
          <p className="text-secondary">
            {holds.length === 0
              ? "No holds in this period."
              : "Every hold in this period was settled or released in time, within its estimate."}
          </p>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Project
                  </th>
                  {HOLD_COLUMNS.map((c) => (
                    <th
                      key={c.label}
                      scope="col"
                      title={c.hint}
                      className="px-4 py-3 text-right font-medium"
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {holdRows.map((row) => (
                  <tr
                    key={row.projectId}
                    className="border-b border-line last:border-0"
                  >
                    <td className="px-4 py-3">{row.projectName}</td>
                    {HOLD_COLUMNS.map((c) => (
                      <td
                        key={c.label}
                        className={`px-4 py-3 text-right whitespace-nowrap tabular-nums ${
                          c.warn(row) ? "font-medium text-danger" : ""
                        }`}
                      >
                        {c.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
