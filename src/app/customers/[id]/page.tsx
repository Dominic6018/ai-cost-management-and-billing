import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { DashboardShell } from "../../dashboard-shell";
import { db } from "@/db";
import { listBillingCustomers, listLedgerEntries } from "@/db/billing";
import { listCreditGrants, usableCredit } from "@/db/billing-credits";
import { plansByCustomer } from "@/db/billing-plans";
import { findCustomerById } from "@/db/billing-portal";
import type { BillingEntryKind } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { monthStart, parseSignedDecimal } from "@/lib/billing";
import { ENTRY_KIND_LABELS, formatStatementUsd } from "@/lib/portal";
import { can } from "@/lib/roles";
import {
  addAdjustmentAction,
  grantCreditAction,
  refundCreditAction,
  reverseEntryAction,
} from "./actions";
import { MoneyForm } from "./money-form";
import { ReasonForm } from "./reason-form";

export const metadata: Metadata = {
  title: "Customer",
};

// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

const utcDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});

/** Entries a reversal can cancel; corrections and applied credit can't be. */
const REVERSIBLE: ReadonlySet<BillingEntryKind> = new Set([
  "adjustment",
  "plan_fee",
  "usage_charge",
  "payment",
]);

const usd = (decimal: string) =>
  formatStatementUsd(parseSignedDecimal(decimal));

export default async function CustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/customers/${id}`);
  const customer = await findCustomerById(db, user.organizationId, id);
  if (!customer) notFound();

  const now = new Date();
  const canManage = can(user, "billing:manage");
  const scope = { organizationId: user.organizationId };
  const [balances, entries, grants, plans] = await Promise.all([
    listBillingCustomers(db, scope),
    listLedgerEntries(db, customer),
    listCreditGrants(db, customer, now),
    plansByCustomer(db, scope, monthStart(now)),
  ]);
  const balance =
    balances.find((row) => row.customer.id === customer.id)?.balanceMicros ??
    0n;
  const plan = plans.get(customer.id);
  const reversed = new Set(
    entries.flatMap((entry) =>
      entry.reversesEntryId ? [entry.reversesEntryId] : [],
    ),
  );

  return (
    <DashboardShell user={user} current="/customers">
      <div className="flex flex-col gap-2">
        <Link href="/customers" className="text-sm text-foreground/60">
          ← Customers
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">
          {customer.name}
        </h1>
        <p className="text-sm text-foreground/60">
          {customer.externalId}
          {" · "}
          {customer.email ?? "No invoice email"}
          {" · "}
          {plan ? `${plan.name} plan this month` : "No plan this month"}
        </p>
      </div>

      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-foreground/10 p-4">
          <dt className="text-sm text-foreground/60">
            {balance < 0n ? "You owe them" : "Balance"}
          </dt>
          <dd
            className="text-2xl font-semibold tabular-nums"
            data-testid="customer-balance"
          >
            {formatStatementUsd(balance < 0n ? -balance : balance)}
          </dd>
        </div>
        <div className="rounded-lg border border-foreground/10 p-4">
          <dt className="text-sm text-foreground/60">Usable credit</dt>
          <dd className="text-2xl font-semibold tabular-nums">
            {formatStatementUsd(usableCredit(grants))}
          </dd>
        </div>
      </dl>

      <section aria-labelledby="ledger-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="ledger-heading" className="text-xl font-semibold">
            Ledger
          </h2>
          <p className="max-w-2xl text-sm text-foreground/60">
            Everything they&apos;ve been billed and paid, newest first. Entries
            are never changed or deleted: a mistake is put right with a
            correction that reverses it.
          </p>
        </div>
        {canManage && (
          <MoneyForm
            action={addAdjustmentAction.bind(null, customer.id)}
            kind="adjustment"
            idempotencyKey={`dashboard-${randomUUID()}`}
          />
        )}
        {entries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-foreground/20 p-6 text-center text-sm text-foreground/70">
            No entries yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-foreground/10">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="border-b border-foreground/10 text-foreground/60">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Date
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Type
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Description
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Amount
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    By
                  </th>
                  {canManage && (
                    <th scope="col" className="px-4 py-3 font-medium">
                      <span className="sr-only">Correct</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="border-b border-foreground/10 last:border-0"
                  >
                    <td className="px-4 py-3 tabular-nums">
                      {utcDate.format(entry.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      {ENTRY_KIND_LABELS[entry.kind]}
                    </td>
                    <td className="px-4 py-3">{entry.description}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {usd(entry.amountUsd)}
                    </td>
                    <td className="px-4 py-3 text-foreground/60">
                      {entry.createdBy}
                    </td>
                    {canManage && (
                      <td className="px-4 py-3">
                        {REVERSIBLE.has(entry.kind) &&
                          (reversed.has(entry.id) ? (
                            <span className="text-xs text-foreground/60">
                              Reversed
                            </span>
                          ) : (
                            <ReasonForm
                              action={reverseEntryAction.bind(
                                null,
                                customer.id,
                                entry.id,
                              )}
                              label={`Reverse "${entry.description}"`}
                              button="Reverse"
                              placeholder="Why, e.g. charged twice"
                            />
                          ))}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="credit-heading" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="credit-heading" className="text-xl font-semibold">
            Prepaid credit
          </h2>
          <p className="max-w-2xl text-sm text-foreground/60">
            Credit they&apos;ve paid in advance. It pays what they owe when
            credit is applied, soonest-expiring first; refunding withdraws
            what&apos;s left of a grant.
          </p>
        </div>
        {canManage && (
          <MoneyForm
            action={grantCreditAction.bind(null, customer.id)}
            kind="credit"
            idempotencyKey={`dashboard-${randomUUID()}`}
          />
        )}
        {grants.length === 0 ? (
          <p className="rounded-lg border border-dashed border-foreground/20 p-6 text-center text-sm text-foreground/70">
            No credit yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-foreground/10">
            <table className="w-full min-w-[48rem] text-left text-sm">
              <thead className="border-b border-foreground/10 text-foreground/60">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Granted
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Description
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Amount
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Used
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Left
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Usable until
                  </th>
                  {canManage && (
                    <th scope="col" className="px-4 py-3 font-medium">
                      <span className="sr-only">Refund</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {grants.map(
                  ({ grant, usedMicros, remainingMicros, expired }) => (
                    <tr
                      key={grant.id}
                      className="border-b border-foreground/10 last:border-0"
                    >
                      <td className="px-4 py-3 tabular-nums">
                        {utcDate.format(grant.createdAt)}
                      </td>
                      <td className="px-4 py-3">{grant.description}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {usd(grant.amountUsd)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatStatementUsd(usedMicros)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatStatementUsd(remainingMicros)}
                      </td>
                      <td className="px-4 py-3">
                        {expired
                          ? "Expired"
                          : grant.expiresAt
                            ? utcDate.format(
                                new Date(grant.expiresAt.getTime() - 1),
                              )
                            : "No expiry"}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3">
                          {!expired && remainingMicros > 0n && (
                            <ReasonForm
                              action={refundCreditAction.bind(
                                null,
                                customer.id,
                                grant.id,
                              )}
                              label={`Refund what's left of "${grant.description}"`}
                              button="Refund"
                              placeholder="Why, e.g. paid back"
                            />
                          )}
                        </td>
                      )}
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}
