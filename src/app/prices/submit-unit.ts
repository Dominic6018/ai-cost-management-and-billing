import type { AddUnitPriceResult } from "@/db/unit-pricing";
import {
  parseUnitPriceForm,
  readUnitPriceForm,
  type UnitPriceFormState,
  type UnitPriceInput,
} from "@/lib/unit-price-form";

export type SubmitUnitPriceResult =
  { ok: true } | { ok: false; state: UnitPriceFormState };

/**
 * Validates the add-unit-price form and saves it. Kept free of Next.js APIs
 * so the server action stays thin and this logic can be unit-tested.
 */
export async function submitUnitPriceForm(
  formData: FormData,
  save: (input: UnitPriceInput) => Promise<AddUnitPriceResult>,
  now: Date = new Date(),
): Promise<SubmitUnitPriceResult> {
  const parsed = parseUnitPriceForm(formData, now);
  if (!parsed.ok) return parsed;

  const result = await save(parsed.input);
  if (result.ok) return { ok: true };

  return {
    ok: false,
    state: {
      values: readUnitPriceForm(formData),
      fieldErrors: {
        effectiveFrom:
          "This unit already has a price starting at this time; choose another",
      },
    },
  };
}
