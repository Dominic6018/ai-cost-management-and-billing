import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { customersOnPlans } from "@/db/billing-charges";
import { DEFAULT_ORGANIZATION_ID } from "@/db/schema";
import { findLateUsage } from "@/db/late-usage";
import { requireUser } from "@/lib/auth";
import { monthLabel } from "@/lib/billing";
import { formatStatementUsd } from "@/lib/portal";
import { finishedMonths } from "@/lib/month-end";
import { can } from "@/lib/roles";
import { parseStripeConfig } from "@/lib/stripe";
import {
  applyCreditAction,
  chargeMonthAction,
  createInvoicesAction,
} from "./actions";
import { RunForm } from "./run-form";

export const metadata: Metadata = {
  title: "Month end",
};

// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

function Step({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={`step-${number}`}
      className="flex flex-col gap-3 card p-5"
    >
      <h2 id={`step-${number}`} className="section-title">
        <span className="mr-2 font-mono text-sm text-secondary">
          {String(number).padStart(2, "0")}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function MonthEndPage() {
  const user = await requireUser("/month-end");
  const canManage = can(user, "billing:manage");
  const installOwner = user.organizationId === DEFAULT_ORGANIZATION_ID;
  const canInvoice = can(user, "stripe:invoice");
  const now = new Date();
  const months = finishedMonths(now);
  const lastMonth = `${months[0]}-01`;
  const scope = { organizationId: user.organizationId };
  const [onPlans, late] = await Promise.all([
    customersOnPlans(db, scope, lastMonth),
    findLateUsage(
      db,
      scope,
      months.map((m) => `${m}-01`),
    ),
  ]);
  const stripe = parseStripeConfig();

  return (
    <DashboardShell user={user} current="/month-end">
      <div className="flex flex-col gap-2">
        <h1 className="page-title">Month end</h1>
        <p className="max-w-2xl text-sm text-secondary">
          Once a month is over: charge each customer for it, use their prepaid
          credit against what they owe, and draft invoices. Every step is safe
          to run again: a month is charged once per customer, and an entry goes
          on one invoice. {onPlans.length} customer(s) were on a plan in{" "}
          {monthLabel(lastMonth)}.
        </p>
        {!canManage && (
          <p className="text-sm text-secondary">
            Only admins can run these steps.
          </p>
        )}
      </div>

      {late.length > 0 && (
        <section
          aria-labelledby="late-usage"
          className="flex flex-col gap-3 card p-5"
          data-testid="late-usage"
        >
          <h2 id="late-usage" className="section-title">
            Usage recorded after its month was charged
          </h2>
          <p className="max-w-2xl text-sm text-secondary">
            These months were charged before all their usage arrived. Charging
            the month again bills the difference once, as a usage adjustment;
            customers see &quot;Usage adjustment&quot; and the month, never the
            AI API cost.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Customer
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Month
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">
                    AI API cost now
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">
                    Usage billed
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Not yet billed
                  </th>
                </tr>
              </thead>
              <tbody>
                {late.map((row) => (
                  <tr
                    key={`${row.customerId}|${row.month}`}
                    className="border-b border-line last:border-0"
                  >
                    <td className="py-2 pr-4">
                      <Link
                        href={`/customers/${row.customerId}`}
                        className="underline"
                      >
                        {row.name}
                      </Link>{" "}
                      <span className="text-secondary">({row.externalId})</span>
                    </td>
                    <td className="py-2 pr-4 tabular-nums">
                      {monthLabel(row.month)}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {formatStatementUsd(row.costMicros)}
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {formatStatementUsd(row.billedMicros)}
                    </td>
                    <td className="py-2 text-right font-medium tabular-nums">
                      {formatStatementUsd(row.dueMicros)}
                      {row.unpriced > 0 && (
                        <span className="block text-xs font-normal text-secondary">
                          held: {row.unpriced} unpriced request(s)
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Step number={1} title="Charge the month">
        <p className="max-w-2xl text-sm text-secondary">
          Posts each customer&apos;s plan fee and usage beyond what it includes
          to their ledger, then applies any prepaid credit. A customer with
          usage that has no price yet is held back, so they&apos;re never billed
          on a cost that&apos;s short. Charging a month again bills only usage
          recorded since it was charged, once.
        </p>
        {canManage && (
          <RunForm
            action={chargeMonthAction}
            button="Charge the month"
            months={months}
          />
        )}
      </Step>

      <Step number={2} title="Apply prepaid credit">
        <p className="max-w-2xl text-sm text-secondary">
          Uses each customer&apos;s prepaid credit against what they owe,
          soonest-expiring first. Charging a month already does this; run it
          after granting credit or adding adjustments.
        </p>
        {canManage && (
          <RunForm action={applyCreditAction} button="Apply credit" />
        )}
      </Step>

      <Step number={3} title="Draft invoices in Stripe">
        <p className="max-w-2xl text-sm text-secondary">
          Creates a draft invoice in Stripe for each customer&apos;s entries not
          yet on one. Nothing is sent: you review and send them from the Stripe
          dashboard. Customers need an invoice email, set on the{" "}
          <Link href="/customers" className="underline">
            customers
          </Link>{" "}
          page.
        </p>
        {!installOwner ? (
          <p
            className="empty-state px-3 py-2 text-sm text-secondary"
            data-testid="stripe-install-only"
          >
            Stripe invoicing uses this installation&apos;s own Stripe account,
            so only its operator can draft invoices. Charging the month and
            applying credit work here as usual: bill your customers from the
            ledger, or share their statements with{" "}
            <Link href="/revenue/portal" className="underline">
              portal links
            </Link>
            .
          </p>
        ) : !stripe.enabled ? (
          <p
            className="empty-state px-3 py-2 text-sm text-secondary"
            data-testid="stripe-off"
          >
            Stripe isn&apos;t set up on this deployment. Add a{" "}
            <code>STRIPE_SECRET_KEY</code> (a test key, <code>sk_test_…</code>)
            to the app&apos;s environment to draft invoices from here.
          </p>
        ) : (
          canInvoice && (
            <RunForm
              action={createInvoicesAction}
              button={`Create draft invoices (${stripe.mode} mode)`}
            />
          )
        )}
      </Step>
    </DashboardShell>
  );
}
