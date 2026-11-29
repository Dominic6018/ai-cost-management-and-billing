import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { customersOnPlans } from "@/db/billing-charges";
import { requireUser } from "@/lib/auth";
import { monthLabel } from "@/lib/billing";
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
      className="flex flex-col gap-3 rounded-lg border border-foreground/10 p-5"
    >
      <h2 id={`step-${number}`} className="text-lg font-semibold">
        <span className="mr-2 font-mono text-sm text-foreground/60">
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
  const now = new Date();
  const months = finishedMonths(now);
  const lastMonth = `${months[0]}-01`;
  const onPlans = await customersOnPlans(
    db,
    { organizationId: user.organizationId },
    lastMonth,
  );
  const stripe = parseStripeConfig();

  return (
    <DashboardShell user={user} current="/month-end">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Month end</h1>
        <p className="max-w-2xl text-sm text-foreground/70">
          Once a month is over: charge each customer for it, use their prepaid
          credit against what they owe, and draft invoices. Every step is safe
          to run again: a month is charged once per customer, and an entry goes
          on one invoice. {onPlans.length} customer(s) were on a plan in{" "}
          {monthLabel(lastMonth)}.
        </p>
        {!canManage && (
          <p className="text-sm text-foreground/60">
            Only admins can run these steps.
          </p>
        )}
      </div>

      <Step number={1} title="Charge the month">
        <p className="max-w-2xl text-sm text-foreground/70">
          Posts each customer&apos;s plan fee and usage beyond what it includes
          to their ledger, then applies any prepaid credit. A customer with
          usage that has no price yet is held back, so they&apos;re never billed
          on a cost that&apos;s short.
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
        <p className="max-w-2xl text-sm text-foreground/70">
          Uses each customer&apos;s prepaid credit against what they owe,
          soonest-expiring first. Charging a month already does this; run it
          after granting credit or adding adjustments.
        </p>
        {canManage && (
          <RunForm action={applyCreditAction} button="Apply credit" />
        )}
      </Step>

      <Step number={3} title="Draft invoices in Stripe">
        <p className="max-w-2xl text-sm text-foreground/70">
          Creates a draft invoice in Stripe for each customer&apos;s entries not
          yet on one. Nothing is sent: you review and send them from the Stripe
          dashboard. Customers need an invoice email, set on the{" "}
          <Link href="/customers" className="underline">
            customers
          </Link>{" "}
          page.
        </p>
        {!stripe.enabled ? (
          <p
            className="rounded-md border border-dashed border-foreground/20 px-3 py-2 text-sm text-foreground/70"
            data-testid="stripe-off"
          >
            Stripe isn&apos;t set up on this deployment. Add a{" "}
            <code>STRIPE_SECRET_KEY</code> (a test key, <code>sk_test_…</code>)
            to the app&apos;s environment to draft invoices from here.
          </p>
        ) : (
          canManage && (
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
