/**
 * The dashboard's plan forms: adding a plan, and choosing a customer's
 * plan from a month on. Fields are checked by the same rules as the
 * command line's plan-add and subscribe.
 */

import {
  parseBillingMonth,
  parsePlanAmount,
  parsePlanName,
  parsePlanSlug,
  parseUsageMultiplier,
} from "./billing";

export interface PlanFormValues {
  slug: string;
  name: string;
  monthlyFeeMicros: bigint;
  includedUsageMicros: bigint;
  usageMultiplier: string;
  monthlyUsageLimitMicros: bigint | null;
}

type PlanField =
  "slug" | "name" | "fee" | "included" | "multiplier" | "usageLimit";

/** What the add form shows after a submission. */
export interface PlanFormState {
  values: Record<PlanField, string>;
  fieldErrors: Partial<Record<PlanField, string>>;
  added?: { slug: string; name: string };
}

export const EMPTY_PLAN_FORM: PlanFormState = {
  values: {
    slug: "",
    name: "",
    fee: "",
    included: "0",
    multiplier: "1",
    usageLimit: "",
  },
  fieldErrors: {},
};

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

export type ParsePlanFormResult =
  { ok: true; values: PlanFormValues } | { ok: false; state: PlanFormState };

export function parsePlanForm(formData: FormData): ParsePlanFormResult {
  const raw: PlanFormState["values"] = {
    slug: text(formData, "slug"),
    name: text(formData, "name"),
    fee: text(formData, "fee"),
    included: text(formData, "included"),
    multiplier: text(formData, "multiplier"),
    usageLimit: text(formData, "usageLimit"),
  };
  const slug = parsePlanSlug(raw.slug);
  const name = parsePlanName(raw.name);
  const fee = parsePlanAmount(raw.fee, "The monthly fee");
  const included = parsePlanAmount(raw.included, "The included usage");
  const multiplier = parseUsageMultiplier(raw.multiplier);
  const usageLimit =
    raw.usageLimit.trim() === ""
      ? null
      : parsePlanAmount(raw.usageLimit, "The usage limit");

  const fieldErrors: PlanFormState["fieldErrors"] = {};
  if (!slug.ok) fieldErrors.slug = slug.error;
  if (!name.ok) fieldErrors.name = name.error;
  if (!fee.ok) fieldErrors.fee = fee.error;
  if (!included.ok) fieldErrors.included = included.error;
  if (!multiplier.ok) fieldErrors.multiplier = multiplier.error;
  if (usageLimit && !usageLimit.ok) fieldErrors.usageLimit = usageLimit.error;
  if (
    !slug.ok ||
    !name.ok ||
    !fee.ok ||
    !included.ok ||
    !multiplier.ok ||
    (usageLimit && !usageLimit.ok)
  ) {
    return { ok: false, state: { values: raw, fieldErrors } };
  }
  return {
    ok: true,
    values: {
      slug: slug.value,
      name: name.value,
      monthlyFeeMicros: fee.value,
      includedUsageMicros: included.value,
      usageMultiplier: multiplier.value,
      monthlyUsageLimitMicros: usageLimit ? usageLimit.value : null,
    },
  };
}

/** The months a plan change can start in: this one and the next few. */
export function planChangeMonths(now: Date, count = 4): string[] {
  const months: string[] = [];
  for (let i = 0; i < count; i++) {
    const first = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1),
    );
    months.push(first.toISOString().slice(0, 7));
  }
  return months;
}

/** A customer's plan change: a plan's slug, or "" for no plan. */
export interface PlanChangeValues {
  planSlug: string | null;
  /** The first of the month it starts, e.g. "2026-12-01". */
  from: string;
}

export function parsePlanChange(
  formData: FormData,
  now: Date,
): { ok: true; values: PlanChangeValues } | { ok: false; error: string } {
  const planSlug = text(formData, "plan").trim();
  const month = text(formData, "from").trim();
  if (!planChangeMonths(now).includes(month)) {
    return { ok: false, error: "Choose this month or a later one" };
  }
  const from = parseBillingMonth(month);
  if (!from.ok) return { ok: false, error: from.error };
  if (planSlug !== "") {
    const slug = parsePlanSlug(planSlug);
    if (!slug.ok) return { ok: false, error: "Choose one of your plans" };
  }
  return {
    ok: true,
    values: { planSlug: planSlug === "" ? null : planSlug, from: from.value },
  };
}

/** What a customer's plan form shows after a submission. */
export interface PlanChangeState {
  error?: string;
  message?: string;
}
