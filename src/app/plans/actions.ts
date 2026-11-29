"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { userActor } from "@/db/audit";
import { createBillingPlan } from "@/db/billing-plans";
import { requirePermission } from "@/lib/auth";
import {
  EMPTY_PLAN_FORM,
  parsePlanForm,
  type PlanFormState,
} from "@/lib/billing-plan-form";

// Server actions can be called from any route, so this checks the session
// and role itself, and adds the plan to the admin's own organization.

export async function addPlanAction(
  _previous: PlanFormState | undefined,
  formData: FormData,
): Promise<PlanFormState> {
  const user = await requirePermission("billing:manage");
  const parsed = parsePlanForm(formData);
  if (!parsed.ok) return parsed.state;

  const result = await createBillingPlan(db, userActor(user), {
    organizationId: user.organizationId,
    ...parsed.values,
  });
  if (!result.ok) {
    return {
      values: {
        slug: parsed.values.slug,
        name: parsed.values.name,
        fee: String(formData.get("fee") ?? ""),
        included: String(formData.get("included") ?? ""),
        multiplier: String(formData.get("multiplier") ?? ""),
        usageLimit: String(formData.get("usageLimit") ?? ""),
      },
      fieldErrors: {
        slug: `There's already a plan called "${parsed.values.slug}"; plans can't be changed, so add one with a new slug`,
      },
    };
  }
  revalidatePath("/plans");
  revalidatePath("/customers");
  return {
    ...EMPTY_PLAN_FORM,
    added: { slug: result.plan.slug, name: result.plan.name },
  };
}
