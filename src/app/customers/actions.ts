"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { userActor } from "@/db/audit";
import { createBillingCustomer, setBillingCustomerEmail } from "@/db/billing";
import { changePlan, findBillingPlan } from "@/db/billing-plans";
import { findCustomerById } from "@/db/billing-portal";
import { parseCustomerEmail } from "@/lib/billing";
import {
  EMPTY_CUSTOMER_FORM,
  parseCustomerForm,
  type CustomerEmailState,
  type CustomerFormState,
} from "@/lib/billing-customer-form";
import { requirePermission } from "@/lib/auth";
import { parsePlanChange, type PlanChangeState } from "@/lib/billing-plan-form";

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

export async function setCustomerPlanAction(
  customerId: string,
  _previous: PlanChangeState | undefined,
  formData: FormData,
): Promise<PlanChangeState> {
  const user = await requirePermission("billing:manage");
  const now = new Date();
  const parsed = parsePlanChange(formData, now);
  if (!parsed.ok) return { error: parsed.error };

  const scope = { organizationId: user.organizationId };
  const customer = await findCustomerById(db, user.organizationId, customerId);
  if (!customer) return { error: "This customer no longer exists" };
  const { planSlug, from } = parsed.values;
  const plan = planSlug ? await findBillingPlan(db, scope, planSlug) : null;
  if (planSlug && !plan) return { error: "Choose one of your plans" };

  const result = await changePlan(
    db,
    userActor(user),
    customer,
    plan ?? null,
    from,
    now,
  );
  if (!result.ok) {
    return {
      error:
        result.error === "unchanged"
          ? "Nothing to change: that's already their plan from then"
          : "Plans change from the current month on",
    };
  }
  revalidatePath("/customers");
  revalidatePath("/plans");
  const month = from.slice(0, 7);
  return {
    message: plan ? `On ${plan.name} from ${month}` : `No plan from ${month}`,
  };
}
