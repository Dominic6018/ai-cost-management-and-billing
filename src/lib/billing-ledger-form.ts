/**
 * The forms on a customer's page: adjustments and reversals on the
 * ledger, and prepaid credit granted and refunded. Fields are checked by
 * the same rules as the command line's adjust, reverse, grant-credit and
 * refund-credit.
 */

import {
  parseCreditExpiry,
  parseEntryAmount,
  parseEntryDescription,
  parseEntryKey,
} from "./billing";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/** What an adjustment or grant form shows after a submission. */
export interface MoneyFormState {
  values: { amount: string; reason: string; expires: string };
  fieldErrors: Partial<Record<"amount" | "reason" | "expires", string>>;
  formError?: string;
  /** What was recorded, to confirm. */
  message?: string;
}

export const EMPTY_MONEY_FORM: MoneyFormState = {
  values: { amount: "", reason: "", expires: "" },
  fieldErrors: {},
};

export interface AdjustmentValues {
  amountMicros: bigint;
  description: string;
  /** Unique per form shown, so a second submission records nothing new. */
  entryKey: string;
}

export function parseAdjustmentForm(
  formData: FormData,
):
  | { ok: true; values: AdjustmentValues }
  | { ok: false; state: MoneyFormState } {
  const raw = {
    amount: text(formData, "amount"),
    reason: text(formData, "reason"),
    expires: "",
  };
  const amount = parseEntryAmount(raw.amount);
  const reason = parseEntryDescription(raw.reason);
  const key = parseEntryKey(text(formData, "entryKey"));
  const fieldErrors: MoneyFormState["fieldErrors"] = {};
  if (!amount.ok) fieldErrors.amount = amount.error;
  if (!reason.ok) fieldErrors.reason = reason.error;
  if (!amount.ok || !reason.ok || !key.ok) {
    return {
      ok: false,
      state: {
        values: raw,
        fieldErrors,
        formError: key.ok ? undefined : "Reload the page and try again",
      },
    };
  }
  return {
    ok: true,
    values: {
      amountMicros: amount.value,
      description: reason.value,
      entryKey: key.value,
    },
  };
}

export interface GrantValues {
  amountMicros: bigint;
  description: string;
  /** The end of the last day it can be used, or null for never. */
  expiresAt: Date | null;
  grantKey: string;
}

export function parseGrantForm(
  formData: FormData,
): { ok: true; values: GrantValues } | { ok: false; state: MoneyFormState } {
  const raw = {
    amount: text(formData, "amount"),
    reason: text(formData, "reason"),
    expires: text(formData, "expires"),
  };
  const amount = parseEntryAmount(raw.amount);
  const reason = parseEntryDescription(raw.reason);
  const expires =
    raw.expires.trim() === "" ? null : parseCreditExpiry(raw.expires);
  const key = parseEntryKey(text(formData, "grantKey"));
  const fieldErrors: MoneyFormState["fieldErrors"] = {};
  if (!amount.ok) fieldErrors.amount = amount.error;
  else if (amount.value <= 0n) {
    fieldErrors.amount = "Credit is a positive amount";
  }
  if (!reason.ok) fieldErrors.reason = reason.error;
  if (expires && !expires.ok) fieldErrors.expires = expires.error;
  if (
    !amount.ok ||
    amount.value <= 0n ||
    !reason.ok ||
    (expires && !expires.ok) ||
    !key.ok
  ) {
    return {
      ok: false,
      state: {
        values: raw,
        fieldErrors,
        formError: key.ok ? undefined : "Reload the page and try again",
      },
    };
  }
  return {
    ok: true,
    values: {
      amountMicros: amount.value,
      description: reason.value,
      expiresAt: expires ? expires.value : null,
      grantKey: key.value,
    },
  };
}

/** A reversal's or refund's reason: required, as on the command line. */
export function parseReason(
  formData: FormData,
): { ok: true; reason: string } | { ok: false; error: string } {
  const reason = parseEntryDescription(text(formData, "reason"));
  return reason.ok
    ? { ok: true, reason: reason.value }
    : { ok: false, error: reason.error };
}

/** What a reverse or refund form shows after a submission. */
export interface ReasonFormState {
  error?: string;
  message?: string;
}
