import { describe, expect, it } from "vitest";
import { USAGE_UNITS } from "@/db/schema";
import { UNIT_PRICE_UNITS } from "./unit-price-form";
import {
  describeUnits,
  hasUnits,
  NO_UNITS,
  sameUnits,
  unitColumns,
  unitCostMicros,
  unitQuantities,
  unitsPayloadSchema,
} from "./units";

const parse = (value: unknown) => unitsPayloadSchema.safeParse(value);

describe("unitsPayloadSchema", () => {
  it("accepts each unit and fills the rest with zero", () => {
    expect(parse({ images: 2, imageTier: "1024x1024-hd" }).data).toEqual({
      images: 2,
      imageTier: "1024x1024-hd",
      megapixels: "0.000000",
      seconds: "0.000000",
      requests: 0,
    });
    expect(parse({ megapixels: 4.194304 }).data?.megapixels).toBe("4.194304");
    expect(parse({ seconds: 12.5 }).data?.seconds).toBe("12.500000");
    expect(parse({ requests: 3 }).data?.requests).toBe(3);
  });

  it("keeps decimals exact, without float noise", () => {
    expect(parse({ seconds: 0.1 }).data?.seconds).toBe("0.100000");
    expect(parse({ megapixels: 99_999_999.999999 }).data?.megapixels).toBe(
      "99999999.999999",
    );
  });

  it("refuses unknown units and any cost the caller sends", () => {
    expect(parse({ tokens: 5 }).success).toBe(false);
    expect(parse({ images: 1, costUsd: 0.04 }).success).toBe(false);
    expect(parse({ images: 1, rateUsd: "0.04" }).success).toBe(false);
  });

  it("refuses negative, fractional and over-precise quantities", () => {
    expect(parse({ images: -1 }).success).toBe(false);
    expect(parse({ images: 1.5 }).success).toBe(false);
    expect(parse({ requests: 0.5 }).success).toBe(false);
    expect(parse({ seconds: -0.1 }).success).toBe(false);
    expect(parse({ seconds: 1.0000001 }).success).toBe(false);
    expect(parse({ megapixels: 100_000_000 }).success).toBe(false);
    expect(parse({ seconds: "3" }).success).toBe(false);
  });

  it("only takes an image tier with images, in the tier format", () => {
    expect(parse({ imageTier: "hd" }).success).toBe(false);
    expect(parse({ images: 0, imageTier: "hd" }).success).toBe(false);
    expect(parse({ images: 1, imageTier: "HD" }).success).toBe(false);
    expect(parse({ images: 1, imageTier: "" }).success).toBe(false);
    expect(parse({ images: 1, imageTier: "a".repeat(41) }).success).toBe(false);
    expect(parse({ images: 1 }).data?.imageTier).toBeNull();
  });
});

describe("unitQuantities", () => {
  it("lists only the units used, in millionths", () => {
    expect(
      unitQuantities({
        images: 2,
        imageTier: "hd",
        megapixels: "0",
        seconds: "1.5",
        requests: 0,
      }),
    ).toEqual([
      { unit: "image", imageTier: "hd", quantityMicros: 2_000_000n },
      { unit: "second", imageTier: "", quantityMicros: 1_500_000n },
    ]);
    expect(unitQuantities(undefined)).toEqual([]);
    expect(hasUnits(NO_UNITS)).toBe(false);
    expect(hasUnits({ ...NO_UNITS, requests: 1 })).toBe(true);
  });
});

describe("unitCostMicros", () => {
  it("prices each unit at its rate", () => {
    // 3 images at $0.04
    expect(
      unitCostMicros([{ quantityMicros: 3_000_000n, rateUsd: "0.04" }]),
    ).toBe(120_000n);
    // 4.194304 megapixels at $0.0125
    expect(
      unitCostMicros([{ quantityMicros: 4_194_304n, rateUsd: "0.0125" }]),
    ).toBe(52_429n); // 52_428.8 rounds up
    // 7.25 seconds at $0.10
    expect(
      unitCostMicros([{ quantityMicros: 7_250_000n, rateUsd: "0.10" }]),
    ).toBe(725_000n);
    // 1 request at $0.005
    expect(
      unitCostMicros([{ quantityMicros: 1_000_000n, rateUsd: "0.005" }]),
    ).toBe(5_000n);
  });

  it("sums exactly, then rounds once, half up", () => {
    // 0.0000005 + 0.0000005 = 0.000001: rounding each first would give 2.
    const half = { quantityMicros: 1n, rateUsd: "0.5" };
    expect(unitCostMicros([half])).toBe(1n);
    expect(unitCostMicros([half, half])).toBe(1n);
    expect(unitCostMicros([{ quantityMicros: 1n, rateUsd: "0.499999" }])).toBe(
      0n,
    );
    expect(unitCostMicros([])).toBe(0n);
  });
});

describe("sameUnits", () => {
  const units = {
    images: 1,
    imageTier: "hd",
    megapixels: "1.5",
    seconds: "0",
    requests: 0,
  };
  it("compares amounts, not their spelling", () => {
    expect(sameUnits(units, { ...units, megapixels: "1.500000" })).toBe(true);
    expect(sameUnits(undefined, NO_UNITS)).toBe(true);
    expect(sameUnits(units, { ...units, imageTier: "sd" })).toBe(false);
    expect(sameUnits(units, { ...units, images: 2 })).toBe(false);
    expect(sameUnits(units, undefined)).toBe(false);
  });
});

describe("unitColumns and describeUnits", () => {
  it("stores no tier without images and labels what was used", () => {
    expect(unitColumns(undefined)).toEqual({
      imageCount: 0,
      imageTier: null,
      megapixels: "0",
      computeSeconds: "0",
      requestUnits: 0,
    });
    expect(
      describeUnits({
        images: 2,
        imageTier: "1024x1024-hd",
        megapixels: "4.194304",
        seconds: "12.500000",
        requests: 1,
      }),
    ).toEqual([
      "2 images · 1024x1024-hd",
      "4.194304 MP",
      "12.5 s",
      "1 request",
    ]);
  });
});

it("the form's units match the database's", () => {
  expect([...UNIT_PRICE_UNITS]).toEqual([...USAGE_UNITS]);
});
