import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { getRevenueInputs } from "@/db/revenue";
import { requireUser } from "@/lib/auth";
import {
  formatEntryUsd,
  monthLabel,
  monthStart,
  nextMonth,
  parseBillingMonth,
} from "@/lib/billing";
import { formatUsd } from "@/lib/cost";
import { REPOSITORY_URL } from "@/lib/product";
import { formatShare, revenueReport } from "@/lib/revenue";

export const metadata: Metadata = {
  title: "Revenue and AI API cost",
};

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ month?: string | string[] }>;

/** The first of the month before the one starting `month`. */
function previousMonth(month: string): string {
  const day = new Date(`${month}T00:00:00Z`);
  return monthStart(new Date(day.getTime() - 86_400_000));
}

function Amount({ micros }: { micros: bigint }) {
  return (
    <span title={formatEntryUsd(micros)}>
      {formatUsd(Number(micros) / 1_000_000)}
    </span>
  );
}

export default async function RevenuePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const user = await requireUser("/revenue");
  const params = await searchParams;
  const current = monthStart(new Date());
  const requested = Array.isArray(params.month)
    ? params.month[0]
    : params.month;
  const parsed = requested ? parseBillingMonth(requested) : null;
  const month = parsed?.ok ? parsed.value : current;

  const report = revenueReport(
    await getRevenueInputs(db, { organizationId: user.organizationId }, month),
  );
  const { total } = report;
  const inProgress = month >= current;

  return (
    <DashboardShell user={user} current="/revenue">
      <div className="flex flex-col gap-1">
        <h1 className="page-title">Revenue and AI API cost</h1>
      </div>
      <p className="max-w-3xl text-sm text-secondary">
        What each customer was billed in the month, from the{" "}
        <a
          href={`${REPOSITORY_URL}/blob/main/docs/BILLING.md`}
          className="underline"
        >
          billing ledger
        </a>
        , against what their usage cost at provider prices. The difference is
        revenue minus AI API cost only: hosting, staff and every other cost are
        left out, so it isn&apos;t profit. Revenue counts the month&apos;s plan
        fees and usage charges, and adjustments made during it; applied credit
        is a way of paying, so it doesn&apos;t reduce revenue. Billed isn&apos;t
        money received: collected is the part on invoices paid in Stripe (live
        mode), and outstanding is the rest, unpaid or not yet invoiced. Months
        are UTC.
      </p>

      <nav className="flex items-center gap-4 text-sm" aria-label="Month">
        <Link
          href={`/revenue?month=${monthLabel(previousMonth(month))}`}
          className="underline"
        >
          ← {monthLabel(previousMonth(month))}
        </Link>
        <span className="font-medium tabular-nums">{monthLabel(month)}</span>
        {!inProgress && (
          <Link
            href={`/revenue?month=${monthLabel(nextMonth(month))}`}
            className="underline"
          >
            {monthLabel(nextMonth(month))} →
          </Link>
        )}
      </nav>

      {inProgress && (
        <p className="text-sm text-secondary">
          This month isn&apos;t over: its plan fees and usage charges are posted
          once it is, so revenue here is only what&apos;s been billed so far.
        </p>
      )}
      {total.unpriced > 0 && (
        <p className="banner-warning px-4 py-3 text-sm">
          {total.unpriced.toLocaleString("en-US")} request(s) this month have no
          price yet, so AI API cost is understated. Add the missing prices and
          run <code>npm run reprice</code>.
        </p>
      )}

      {report.flagged > 0 && (
        <p className="banner-danger px-4 py-3 text-sm" data-testid="cost-flag">
          {report.flagged} customer(s) cost more in AI API usage than they were
          billed for {monthLabel(month)}. Check their plan, its included usage
          and multiplier, or usage that has no billing customer.
        </p>
      )}
      {report.rows.length === 0 ? (
        <p className="text-secondary">
          Nothing billed or used in {monthLabel(month)}.
        </p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Customer
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Revenue
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right font-medium"
                  title="Revenue on invoices paid in Stripe (live mode)"
                >
                  Collected
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right font-medium"
                  title="Revenue not yet collected: unpaid, or not yet invoiced"
                >
                  Outstanding
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  AI API cost
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Revenue minus AI API cost
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right font-medium"
                  title="Revenue minus AI API cost, as a share of revenue"
                >
                  Share of revenue
                </th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row) => (
                <tr key={row.customerId ?? ""} className="border-b border-line">
                  <td className="px-4 py-3">
                    {row.customerId === null ? (
                      <span className="text-secondary">
                        No customer on the usage
                      </span>
                    ) : (
                      <>
                        <span>{row.name ?? row.customerId}</span>{" "}
                        <span className="text-secondary">
                          {row.name
                            ? row.customerId
                            : "(not a billing customer)"}
                        </span>
                      </>
                    )}
                    {row.unpriced > 0 && (
                      <span className="ml-2 text-warning">
                        {row.unpriced} unpriced
                      </span>
                    )}
                    {row.costsMoreThanRevenue && (
                      <span className="badge badge-danger ml-2">
                        Costs more than billed
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <Amount micros={row.revenueMicros} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <Amount micros={row.collectedMicros} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <Amount micros={row.outstandingMicros} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <Amount micros={row.costMicros} />
                  </td>
                  <td
                    className={`px-4 py-3 text-right tabular-nums ${
                      row.differenceMicros < 0n
                        ? "font-medium text-danger "
                        : ""
                    }`}
                  >
                    <Amount micros={row.differenceMicros} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatShare(row.sharePermille)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="font-medium">
              <tr>
                <td className="px-4 py-3">Total</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <Amount micros={total.revenueMicros} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <Amount micros={total.collectedMicros} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <Amount micros={total.outstandingMicros} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <Amount micros={total.costMicros} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <Amount micros={total.differenceMicros} />
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {formatShare(total.sharePermille)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </DashboardShell>
  );
}
