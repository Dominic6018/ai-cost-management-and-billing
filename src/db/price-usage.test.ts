import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { NO_UNITS, type UnitUsage } from "@/lib/units";
import type { ModelPricing, ModelUnitPricing } from "./schema";
import { priceUsage, type PricedFields } from "./usage";

/**
 * A stand-in database answering `select().from(table)...` with fixed rows.
 * The SQL key filters (provider, model, tier, unit) narrow nothing here;
 * the date and unit selection under test runs in code.
 */
function fakeDb(tables: {
  model_pricing?: Partial<ModelPricing>[];
  model_unit_pricing?: Partial<ModelUnitPricing>[];
}) {
  return {
    select: () => ({
      from: (table: Parameters<typeof getTableName>[0]) => {
        const rows =
          tables[getTableName(table) as keyof typeof tables] ?? ([] as never[]);
        const result = Object.assign(Promise.resolve(rows), {
          orderBy: () => Promise.resolve(rows),
        });
        return { where: () => result };
      },
    }),
  } as unknown as Parameters<typeof priceUsage>[0];
}

const jan = new Date("2026-01-01T00:00:00Z");
const nov = new Date("2026-11-01T00:00:00Z");
const nov16 = new Date("2026-11-16T00:00:00Z");

const tokenPrice: Partial<ModelPricing> = {
  effectiveFrom: jan,
  effectiveTo: null,
  inputPerMTokUsd: "5",
  outputPerMTokUsd: "40",
  cachedInputPerMTokUsd: null,
  cacheWritePerMTokUsd: null,
  cacheWrite1hPerMTokUsd: null,
  longContextThresholdTokens: null,
  longInputPerMTokUsd: null,
  longOutputPerMTokUsd: null,
  longCachedInputPerMTokUsd: null,
  longCacheWritePerMTokUsd: null,
  longCacheWrite1hPerMTokUsd: null,
  batchMultiplier: "0.5",
  webSearchPer1kUsd: null,
  audioInputPerMTokUsd: null,
  cachedAudioInputPerMTokUsd: null,
  audioOutputPerMTokUsd: null,
  imageInputPerMTokUsd: null,
  cachedImageInputPerMTokUsd: null,
  imageOutputPerMTokUsd: null,
};

function unitPrice(
  unit: ModelUnitPricing["unit"],
  rateUsd: string,
  extra: Partial<ModelUnitPricing> = {},
): Partial<ModelUnitPricing> {
  return {
    unit,
    imageTier: "",
    rateUsd,
    effectiveFrom: jan,
    effectiveTo: null,
    ...extra,
  };
}

function usage(
  units: Partial<UnitUsage> | undefined,
  extra: Partial<PricedFields> = {},
): PricedFields {
  return {
    provider: "other",
    model: "studio/image-1",
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteInputTokens: 0,
    cacheWrite1hInputTokens: 0,
    webSearchRequests: 0,
    audioInputTokens: 0,
    cachedAudioInputTokens: 0,
    audioOutputTokens: 0,
    imageInputTokens: 0,
    cachedImageInputTokens: 0,
    imageOutputTokens: 0,
    serviceTier: "standard",
    occurredAt: nov,
    units: units === undefined ? undefined : { ...NO_UNITS, ...units },
    ...extra,
  };
}

describe("priceUsage with units", () => {
  const db = fakeDb({
    model_unit_pricing: [
      unitPrice("image", "0.04"),
      unitPrice("image", "0.08", { imageTier: "1024x1024-hd" }),
      unitPrice("megapixel", "0.0125"),
      unitPrice("second", "0.10"),
      unitPrice("request", "0.005"),
    ],
  });

  it.each([
    ["image", { images: 3 }, 120_000n],
    ["image at a tier", { images: 2, imageTier: "1024x1024-hd" }, 160_000n],
    ["megapixel", { megapixels: "4.194304" }, 52_429n],
    ["second", { seconds: "7.25" }, 725_000n],
    ["request", { requests: 4 }, 20_000n],
  ] as const)("prices per %s, with no token price", async (_, units, cost) => {
    expect(await priceUsage(db, usage(units))).toEqual({
      ok: true,
      costMicros: cost,
      searchMicros: 0n,
      unitMicros: cost,
    });
  });

  it("adds tokens and units on one request", async () => {
    const mixed = fakeDb({
      model_pricing: [tokenPrice],
      model_unit_pricing: [unitPrice("image", "0.04")],
    });
    // 1,000 in at $5/M + 200 out at $40/M = $0.013, plus 2 images at $0.04
    expect(
      await priceUsage(
        mixed,
        usage({ images: 2 }, { inputTokens: 1000, outputTokens: 200 }),
      ),
    ).toEqual({
      ok: true,
      costMicros: 13_000n + 80_000n,
      searchMicros: 0n,
      unitMicros: 80_000n,
    });
  });

  it("needs the token price when a request has tokens as well", async () => {
    expect(
      await priceUsage(db, usage({ images: 1 }, { inputTokens: 10 })),
    ).toEqual({ ok: false, reason: "no_pricing" });
  });

  it("leaves usage unpriced when any unit has no rate", async () => {
    const imagesOnly = fakeDb({
      model_unit_pricing: [unitPrice("image", "0.04")],
    });
    expect(await priceUsage(imagesOnly, usage({ seconds: "3" }))).toEqual({
      ok: false,
      reason: "no_unit_pricing",
    });
    // Never part priced: the images have a rate, the seconds don't.
    expect(
      await priceUsage(imagesOnly, usage({ images: 1, seconds: "3" })),
    ).toEqual({ ok: false, reason: "no_unit_pricing" });
    // A tier is its own price; there's no fallback to the untiered one.
    expect(
      await priceUsage(imagesOnly, usage({ images: 1, imageTier: "4k" })),
    ).toEqual({ ok: false, reason: "no_unit_pricing" });
  });

  it("uses the rate in effect when each image was made, mid-month", async () => {
    const changed = fakeDb({
      model_unit_pricing: [
        unitPrice("image", "0.04", { effectiveFrom: jan, effectiveTo: nov16 }),
        unitPrice("image", "0.03", { effectiveFrom: nov16 }),
      ],
    });
    const at = (iso: string) =>
      priceUsage(changed, usage({ images: 1 }, { occurredAt: new Date(iso) }));
    expect(await at("2026-11-15T23:59:59.999Z")).toMatchObject({
      costMicros: 40_000n,
    });
    // Ranges are half-open: the new rate applies from its start.
    expect(await at("2026-11-16T00:00:00Z")).toMatchObject({
      costMicros: 30_000n,
    });
    expect(await at("2025-12-31T23:59:59Z")).toEqual({
      ok: false,
      reason: "no_unit_pricing",
    });
  });

  it("refuses batch for units, which only have standard rates", async () => {
    expect(
      await priceUsage(db, usage({ images: 1 }, { serviceTier: "batch" })),
    ).toEqual({ ok: false, reason: "no_batch_pricing" });
  });

  it("leaves token-only usage as it was", async () => {
    const tokens = fakeDb({ model_pricing: [tokenPrice] });
    const expected = {
      ok: true,
      costMicros: 13_000n,
      searchMicros: 0n,
      unitMicros: 0n,
    };
    const fields = { inputTokens: 1000, outputTokens: 200 };
    expect(await priceUsage(tokens, usage(undefined, fields))).toEqual(
      expected,
    );
    expect(await priceUsage(tokens, usage(NO_UNITS, fields))).toEqual(expected);
    // A record with neither tokens nor units still needs the token price.
    expect(await priceUsage(fakeDb({}), usage(undefined))).toEqual({
      ok: false,
      reason: "no_pricing",
    });
  });
});
