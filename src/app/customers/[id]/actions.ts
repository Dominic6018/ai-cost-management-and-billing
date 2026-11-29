"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { userActor } from "@/db/audit";
import { addAdjustment, reverseLedgerEntry } from "@/db/billing";
import { grantCredit, refundCredit } from "@/db/billing-credits";
import { findCustomerById } from "@/db/billing-portal";
import { requirePermission } from "@/lib/auth";
import {
  EMPTY_MONEY_FORM,
  parseAdjustmentForm,
  parseGrantForm,
  parseReason,
  type MoneyFormState,
  type ReasonFormState,
} from "@/lib/billing-ledger-form";
import { formatStatementUsd } from "@/lib/portal";

// Server actions can be called from any route, so each one checks the
// session and role itself, and finds the customer in the admin's own
// organization, never one the form names elsewhere.

const GONE = "This customer no longer exists";

function refresh(customerId: string) {
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/customers");
}

export async function addAdjustmentAction(
  customerId: string,
  _previous: MoneyFormState | undefined,
  formData: FormData,
): Promise<MoneyFormState> {
  const user = await requirePermission("billing:manage");
  const parsed = parseAdjustmentForm(formData);
  if (!parsed.ok) return parsed.state;
  const customer = await findCustomerById(db, user.organizationId, customerId);
  if (!customer) return { ...EMPTY_MONEY_FORM, formError: GONE };

  const result = await addAdjustment(
    db,
    userActor(user),
    customer,
    parsed.values,
  );
  if (!result.ok) {
    return { ...EMPTY_MONEY_FORM, formError: "Reload the page and try again" };
  }
  refresh(customer.id);
  const amount = formatStatementUsd(parsed.values.amountMicros);
  return {
    ...EMPTY_MONEY_FORM,
    message: result.replayed
      ? `Already recorded: ${amount}, ${parsed.values.description}`
      : `Recorded ${amount}: ${parsed.values.description}`,
  };
}

export async function reverseEntryAction(
  customerId: string,
  entryId: string,
  _previous: ReasonFormState | undefined,
  formData: FormData,
): Promise<ReasonFormState> {
  const user = await requirePermission("billing:manage");
  const reason = parseReason(formData);
  if (!reason.ok) return { error: reason.error };
  const customer = await findCustomerById(db, user.organizationId, customerId);
  if (!customer) return { error: GONE };

  const result = await reverseLedgerEntry(
    db,
    userActor(user),
    { organizationId: user.organizationId },
    { entryId, description: reason.reason },
  );
  if (!result.ok) {
    return {
      error: {
        not_found: "That entry no longer exists",
        is_reversal: "A correction can't be reversed",
        is_credit: "Applied credit can't be reversed",
        already_reversed: "That entry has already been reversed",
      }[result.error],
    };
  }
  refresh(customer.id);
  return { message: "Reversed" };
}

export async function grantCreditAction(
  customerId: string,
  _previous: MoneyFormState | undefined,
  formData: FormData,
): Promise<MoneyFormState> {
  const user = await requirePermission("billing:manage");
  const parsed = parseGrantForm(formData);
  if (!parsed.ok) return parsed.state;
  const customer = await findCustomerById(db, user.organizationId, customerId);
  if (!customer) return { ...EMPTY_MONEY_FORM, formError: GONE };

  const result = await grantCredit(
    db,
    userActor(user),
    customer,
    parsed.values,
  );
  if (!result.ok) {
    return result.error === "already_expired"
      ? {
          values: {
            amount: String(formData.get("amount") ?? ""),
            reason: parsed.values.description,
            expires: String(formData.get("expires") ?? ""),
          },
          fieldErrors: { expires: "That date has already passed" },
        }
      : { ...EMPTY_MONEY_FORM, formError: "Reload the page and try again" };
  }
  refresh(customer.id);
  const amount = formatStatementUsd(parsed.values.amountMicros);
  return {
    ...EMPTY_MONEY_FORM,
    message: result.replayed
      ? `Already granted: ${amount} of credit`
      : `Granted ${amount} of credit`,
  };
}

export async function refundCreditAction(
  customerId: string,
  grantId: string,
  _previous: ReasonFormState | undefined,
  formData: FormData,
): Promise<ReasonFormState> {
  const user = await requirePermission("billing:manage");
  const reason = parseReason(formData);
  if (!reason.ok) return { error: reason.error };
  const customer = await findCustomerById(db, user.organizationId, customerId);
  if (!customer) return { error: GONE };

  const result = await refundCredit(
    db,
    userActor(user),
    { organizationId: user.organizationId },
    { grantId, reason: reason.reason },
  );
  if (!result.ok) {
    return {
      error: {
        not_found: "That credit no longer exists",
        expired: "Expired credit can't be refunded",
        nothing_left: "Nothing is left of that credit",
      }[result.error],
    };
  }
  refresh(customer.id);
  return { message: `Refunded ${formatStatementUsd(result.refundedMicros)}` };
}
