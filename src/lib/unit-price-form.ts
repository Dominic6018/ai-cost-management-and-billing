import { z } from "zod";
import {
  checkedOnField,
  PRICE_FORM_TIERS,
  PRICE_PROVIDERS,
  sourceUrlField,
  utcDateTimeField,
} from "./price-form";

/**
 * The units a price can be per. Kept here rather than imported from the
 * database schema so the form stays client-safe; a test pins it to
 * `USAGE_UNITS`.
 */
export const UNIT_PRICE_UNITS = [
  "image",
  "megapixel",
  "second",
  "request",
] as const;

export type UnitPriceUnit = (typeof UNIT_PRICE_UNITS)[number];

export const UNIT_LABELS: Record<UnitPriceUnit, string> = {
  image: "per image",
  megapixel: "per megapixel",
  second: "per second",
  request: "per request",
};

/** Every field of the add-unit-price form, as submitted. */
export const UNIT_PRICE_FIELDS = [
  "provider",
  "model",
  "serviceTier",
  "unit",
  "imageTier",
  "rateUsd",
  "effectiveFrom",
  "sourceUrl",
  "checkedOn",
] as const;

export type UnitPriceField = (typeof UNIT_PRICE_FIELDS)[number];

/** Fits `numeric(12, 6)`: up to 6 digits before the point and 6 after. */
const RATE = /^\d{1,6}(\.\d{1,6})?$/;

function unitPriceFormSchema(now: Date) {
  return z
    .object({
      provider: z.enum(PRICE_PROVIDERS, { error: "Choose a provider" }),
      serviceTier: z.enum(PRICE_FORM_TIERS, { error: "Choose a tier" }),
      model: z
        .string()
        .trim()
        .min(1, "Model is required")
        .max(100, "Model must be at most 100 characters")
        .regex(
          /^[A-Za-z0-9._:/@-]+$/,
          "Use the model ID as the API takes it, e.g. dall-e-3",
        ),
      unit: z.enum(UNIT_PRICE_UNITS, { error: "Choose a unit" }),
      imageTier: z
        .string()
        .trim()
        .regex(
          /^([a-z0-9][a-z0-9._-]{0,39})?$/,
          "Use 1-40 lowercase letters, digits, '.', '_' or '-', e.g. 1024x1024-hd",
        ),
      rateUsd: z
        .string()
        .trim()
        .regex(RATE, "Enter a USD amount per unit, like 0.04"),
      effectiveFrom: utcDateTimeField,
      sourceUrl: sourceUrlField(
        "Where was this price read? Enter the pricing page's URL",
      ),
      checkedOn: checkedOnField(now),
    })
    .superRefine((values, ctx) => {
      if (values.imageTier !== "" && values.unit !== "image") {
        ctx.addIssue({
          code: "custom",
          path: ["imageTier"],
          message: "Only per-image prices have a tier",
        });
      }
    });
}

export type UnitPriceInput = z.infer<ReturnType<typeof unitPriceFormSchema>>;

/** What the form shows after a submission: field errors and the values to refill. */
export interface UnitPriceFormState {
  fieldErrors: Partial<Record<UnitPriceField, string>>;
  formError?: string;
  values: Record<UnitPriceField, string>;
}

export const EMPTY_UNIT_PRICE_FORM: Record<UnitPriceField, string> = {
  ...(Object.fromEntries(
    UNIT_PRICE_FIELDS.map((field) => [field, ""]),
  ) as Record<UnitPriceField, string>),
  serviceTier: "standard",
  unit: "image",
};

export type ParseUnitPriceFormResult =
  | { ok: true; input: UnitPriceInput }
  | { ok: false; state: UnitPriceFormState };

/** The form's fields as submitted; missing fields are empty. */
export function readUnitPriceForm(
  formData: FormData,
): Record<UnitPriceField, string> {
  return Object.fromEntries(
    UNIT_PRICE_FIELDS.map((field) => {
      const value = formData.get(field);
      return [field, typeof value === "string" ? value : ""];
    }),
  ) as Record<UnitPriceField, string>;
}

export function parseUnitPriceForm(
  formData: FormData,
  now: Date,
): ParseUnitPriceFormResult {
  const values = readUnitPriceForm(formData);
  const result = unitPriceFormSchema(now).safeParse(values);
  if (result.success) return { ok: true, input: result.data };

  const fieldErrors: UnitPriceFormState["fieldErrors"] = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as UnitPriceField | undefined;
    if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
  }
  return { ok: false, state: { values, fieldErrors } };
}
