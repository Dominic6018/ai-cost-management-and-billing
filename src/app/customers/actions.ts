"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { userActor } from "@/db/audit";
import { createBillingCustomer, setBillingCustomerEmail } from "@/db/billing";
import { findCustomerById } from "@/db/billing-portal";
import { parseCustomerEmail } from "@/lib/billing";
import {
  EMPTY_CUSTOMER_FORM,
  parseCustomerForm,
  type CustomerEmailState,
  type CustomerFormState,
} from "@/lib/billing-customer-form";
import { requirePermission } from "@/lib/auth";

// Server actions can be called from any route, so each one checks the
// session and role itself, and works only in the admin's own
// organization, never one the form names.

export async function addCustomerAction(
  _previous: CustomerFormState | undefined,
  formData: FormData,
): Promise<CustomerFormState> {
  const user = await requirePermission("billing:manage");
  const parsed = parseCustomerForm(formData);
  if (!parsed.ok) return parsed.state;

  const result = await createBillingCustomer(db, userActor(user), {
    organizationId: user.organizationId,
    ...parsed.values,
  });
  if (!result.ok) {
    return {
      values: { ...parsed.values, email: parsed.values.email ?? "" },
      fieldErrors: {
        externalId: `There's already a customer with the ID "${parsed.values.externalId}"`,
      },
    };
  }
  revalidatePath("/customers");
  return {
    ...EMPTY_CUSTOMER_FORM,
    added: {
      externalId: result.customer.externalId,
      name: result.customer.name,
    },
  };
}

export async function setCustomerEmailAction(
  customerId: string,
  _previous: CustomerEmailState | undefined,
  formData: FormData,
): Promise<CustomerEmailState> {
  const user = await requirePermission("billing:manage");
  const raw = formData.get("email");
  const value = typeof raw === "string" ? raw : "";
  const email = parseCustomerEmail(value);
  if (!email.ok) return { value, error: email.error };

  const customer = await findCustomerById(db, user.organizationId, customerId);
  if (!customer) return { value, error: "This customer no longer exists" };
  if (customer.email === email.value)
    return { value: email.value, saved: true };

  await setBillingCustomerEmail(db, userActor(user), customer, email.value);
  revalidatePath("/customers");
  return { value: email.value, saved: true };
}
