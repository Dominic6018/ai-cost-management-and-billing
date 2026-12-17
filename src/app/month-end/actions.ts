"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { userActor } from "@/db/audit";
import { listBillingCustomers } from "@/db/billing";
import { chargeMonth, customersOnPlans } from "@/db/billing-charges";
import { applyCredits } from "@/db/billing-credits";
import {
  customersWithOpenEntries,
  invoiceOpenEntries,
} from "@/db/billing-stripe";
import type { BillingCustomer } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { monthLabel, parseSignedDecimal } from "@/lib/billing";
import {
  parseChargeMonth,
  type MonthEndRow,
  type MonthEndState,
} from "@/lib/month-end";
import { formatStatementUsd } from "@/lib/portal";
import { createStripeClient, parseStripeConfig } from "@/lib/stripe";

// Server actions can be called from any route, so each one checks the
// session and role itself, and works only in the admin's own organization.
// Each mirrors its command-line counterpart and is as safe to run again.

const who = (customer: BillingCustomer) =>
  `${customer.name} (${customer.externalId})`;
const usd = formatStatementUsd;

function refresh() {
  revalidatePath("/month-end");
  revalidatePath("/customers");
  revalidatePath("/revenue");
}

/** Charges a finished month to everyone on a plan, then applies credit. */
export async function chargeMonthAction(
  _previous: MonthEndState | undefined,
  formData: FormData,
): Promise<MonthEndState> {
  const user = await requirePermission("billing:manage");
  const now = new Date();
  const parsed = parseChargeMonth(formData.get("month"), now);
  if (!parsed.ok) return { error: parsed.error };
  const { month } = parsed;
  const label = monthLabel(month);
  const actor = userActor(user);

  const customers = await customersOnPlans(
    db,
    { organizationId: user.organizationId },
    month,
  );
  if (customers.length === 0) {
    return { summary: `No customers were on a plan in ${label}.`, rows: [] };
  }
  const rows: MonthEndRow[] = [];
  let posted = 0;
  let trueUps = 0;
  let held = 0;
  for (const customer of customers) {
    const result = await chargeMonth(db, actor, customer, month, now);
    if (!result.ok) {
      if (result.error === "unpriced_usage") {
        held += 1;
        rows.push({
          customer: who(customer),
          detail: `Not charged: ${result.unpriced} request(s) have no price yet. Add the price, reprice the usage, then charge again.`,
          tone: "warning",
        });
      } else {
        rows.push({
          customer: who(customer),
          detail:
            result.error === "open_month"
              ? `${label} hasn't finished yet`
              : "No plan that month; nothing to charge",
          tone: "unchanged",
        });
      }
      continue;
    }
    const { charges } = result;
    const terms = `${result.planSlug}: fee ${usd(charges.feeMicros)}, usage ${usd(charges.billableUsageMicros)}`;
    const credit = await applyCredits(db, actor, customer, now);
    const applied =
      credit.appliedMicros > 0n
        ? `, credit applied ${usd(credit.appliedMicros)}`
        : "";
    if (result.trueUp) {
      trueUps += 1;
      rows.push({
        customer: who(customer),
        detail: `Late usage billed: ${usd(parseSignedDecimal(result.entries[0].amountUsd))} recorded after the month was charged (${terms})${applied}`,
        tone: "done",
      });
      continue;
    }
    if (result.reversed) {
      rows.push({
        customer: who(customer),
        detail: `Usage recorded since the month was charged isn't billed, because its usage charge was reversed. Add an adjustment if it's owed.${applied}`,
        tone: "warning",
      });
      continue;
    }
    if (result.posted) posted += 1;
    rows.push({
      customer: who(customer),
      detail: result.posted
        ? `Charged ${terms}${applied}`
        : `Already charged (${terms})${applied}`,
      tone: result.posted ? "done" : "unchanged",
    });
  }
  refresh();
  return {
    summary:
      `${label}: ${posted} customer(s) charged` +
      (trueUps > 0 ? `, ${trueUps} billed for late usage` : "") +
      (held > 0 ? `, ${held} held back by unpriced usage` : "") +
      ".",
    rows,
  };
}

/** Uses prepaid credit against what each customer owes. */
export async function applyCreditAction(): Promise<MonthEndState> {
  const user = await requirePermission("billing:manage");
  const owing = (
    await listBillingCustomers(db, { organizationId: user.organizationId })
  ).filter((row) => row.balanceMicros > 0n);
  if (owing.length === 0) {
    return {
      summary: "No one owes anything, so no credit was applied.",
      rows: [],
    };
  }
  const actor = userActor(user);
  const rows: MonthEndRow[] = [];
  for (const { customer } of owing) {
    const result = await applyCredits(db, actor, customer);
    rows.push({
      customer: who(customer),
      detail:
        result.appliedMicros > 0n
          ? `Credit applied: ${usd(result.appliedMicros)}`
          : "No usable credit",
      tone: result.appliedMicros > 0n ? "done" : "unchanged",
    });
  }
  refresh();
  const applied = rows.filter((row) => row.tone === "done").length;
  return { summary: `Credit applied for ${applied} customer(s).`, rows };
}

/**
 * Draft Stripe invoices for every ledger entry not yet invoiced. The key
 * is the install's own, so only the install's owners may use it: checked
 * here, before anything about Stripe is read or a client made.
 */
export async function createInvoicesAction(): Promise<MonthEndState> {
  const user = await requirePermission("stripe:invoice");
  const config = parseStripeConfig();
  if (!config.enabled) return { error: config.reason };
  const client = createStripeClient(config);
  const customers = await customersWithOpenEntries(
    db,
    { organizationId: user.organizationId },
    client.mode,
  );
  if (customers.length === 0) {
    return {
      summary: "Nothing to invoice: every entry is on an invoice.",
      rows: [],
    };
  }
  const actor = userActor(user);
  const rows: MonthEndRow[] = [];
  for (const customer of customers) {
    try {
      const result = await invoiceOpenEntries(db, actor, client, customer);
      if (result.ok) {
        rows.push({
          customer: who(customer),
          detail: `Draft invoice for ${usd(result.invoice.amountCents * 10_000n)} (${result.entries} entr${result.entries === 1 ? "y" : "ies"}, ${client.mode} mode)`,
          tone: "done",
        });
      } else if (result.error === "no_email") {
        rows.push({
          customer: who(customer),
          detail:
            "Not invoiced: Stripe sends invoices by email, so add one on the customers page first",
          tone: "warning",
        });
      } else {
        rows.push({
          customer: who(customer),
          detail:
            result.error === "nothing_owed"
              ? `Not invoiced: the open entries come to ${usd(result.balanceCents * 10_000n)}, so nothing is owed`
              : "Nothing to invoice",
          tone: "unchanged",
        });
      }
    } catch (error) {
      rows.push({
        customer: who(customer),
        detail: `Not invoiced: ${error instanceof Error ? error.message : "Stripe failed"}. Run it again to retry; nothing is invoiced twice.`,
        tone: "warning",
      });
    }
  }
  refresh();
  const made = rows.filter((row) => row.tone === "done").length;
  return {
    summary: `${made} draft invoice(s) created in Stripe, in ${client.mode} mode. Review and send them from the Stripe dashboard.`,
    rows,
  };
}
