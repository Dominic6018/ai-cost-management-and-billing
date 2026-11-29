/**
 * The dashboard's billing customer forms: adding a customer, and setting
 * the email their invoices go to. Each field is checked by the same rules
 * as the command line's customer-add and customer-email.
 */

import {
  parseCustomerEmail,
  parseCustomerExternalId,
  parseCustomerName,
} from "./billing";

export interface CustomerFormValues {
  externalId: string;
  name: string;
  /** Optional: Stripe needs it before it invoices them. */
  email: string | null;
}

/** What the add form shows after a submission. */
export interface CustomerFormState {
  values: { externalId: string; name: string; email: string };
  fieldErrors: Partial<Record<keyof CustomerFormValues, string>>;
  formError?: string;
  /** The customer just added, to confirm. */
  added?: { externalId: string; name: string };
}

export const EMPTY_CUSTOMER_FORM: CustomerFormState = {
  values: { externalId: "", name: "", email: "" },
  fieldErrors: {},
};

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

export type ParseCustomerFormResult =
  | { ok: true; values: CustomerFormValues }
  | { ok: false; state: CustomerFormState };

export function parseCustomerForm(formData: FormData): ParseCustomerFormResult {
  const raw = {
    externalId: text(formData, "externalId"),
    name: text(formData, "name"),
    email: text(formData, "email"),
  };
  const externalId = parseCustomerExternalId(raw.externalId);
  const name = parseCustomerName(raw.name);
  const email = raw.email.trim() === "" ? null : parseCustomerEmail(raw.email);
  const fieldErrors: CustomerFormState["fieldErrors"] = {};
  if (!externalId.ok) fieldErrors.externalId = externalId.error;
  if (!name.ok) fieldErrors.name = name.error;
  if (email && !email.ok) fieldErrors.email = email.error;
  if (!externalId.ok || !name.ok || (email && !email.ok)) {
    return { ok: false, state: { values: raw, fieldErrors } };
  }
  return {
    ok: true,
    values: {
      externalId: externalId.value,
      name: name.value,
      email: email ? email.value : null,
    },
  };
}

/** What a customer's email form shows after a submission. */
export interface CustomerEmailState {
  value: string;
  error?: string;
  saved?: boolean;
}
