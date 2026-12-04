import { describe, expect, it, vi } from "vitest";
import type { ModelUnitPricing } from "@/db/schema";
import { submitUnitPriceForm } from "./submit-unit";

const now = new Date("2026-12-01T12:00:00Z");

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const valid = {
  provider: "openai",
  model: "dall-e-3",
  serviceTier: "standard",
  unit: "image",
  imageTier: "1024x1024-hd",
  rateUsd: "0.08",
  effectiveFrom: "2026-12-01T00:00",
  sourceUrl: "https://openai.com/api/pricing/",
  checkedOn: "2026-12-01",
};

describe("submitUnitPriceForm", () => {
  it("saves a valid unit price", async () => {
    const save = vi.fn().mockResolvedValue({
      ok: true,
      price: {} as ModelUnitPricing,
      ended: 0,
    });
    expect(await submitUnitPriceForm(form(valid), save, now)).toEqual({
      ok: true,
    });
    expect(save).toHaveBeenCalledWith({
      ...valid,
      effectiveFrom: new Date("2026-12-01T00:00:00Z"),
    });
  });

  it("refuses a tier on a unit other than images", async () => {
    const save = vi.fn();
    const result = await submitUnitPriceForm(
      form({ ...valid, unit: "second" }),
      save,
      now,
    );
    expect(result.ok || result.state.fieldErrors.imageTier).toBe(
      "Only per-image prices have a tier",
    );
    expect(save).not.toHaveBeenCalled();
  });

  it("refuses free-form units and bad rates", async () => {
    const save = vi.fn();
    const result = await submitUnitPriceForm(
      form({ ...valid, unit: "token", rateUsd: "-1" }),
      save,
      now,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.state.fieldErrors).toHaveProperty("unit");
      expect(result.state.fieldErrors).toHaveProperty("rateUsd");
    }
  });

  it("explains a clash with an existing start", async () => {
    const save = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "duplicate_start" });
    const result = await submitUnitPriceForm(form(valid), save, now);
    expect(result.ok || result.state.fieldErrors.effectiveFrom).toMatch(
      /already has a price/,
    );
  });
});
