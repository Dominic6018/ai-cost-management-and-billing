import { z } from "zod";
import type { UsageUnit } from "@/db/schema";
import { microsToDecimal, toMicros } from "./budget";

/**
 * Usage priced per unit rather than per token: generated images (at one
 * resolution tier), megapixels, seconds of compute and requests. Images and
 * requests are whole numbers; megapixels and seconds keep up to 6 decimals,
 * held as exact decimal strings.
 */
export interface UnitUsage {
  images: number;
  /** The resolution or quality tier the images are priced at, if any. */
  imageTier: string | null;
  /** Decimal string with up to 6 places, e.g. "4.194304". */
  megapixels: string;
  /** Decimal string with up to 6 places. */
  seconds: string;
  requests: number;
}

export const NO_UNITS: UnitUsage = {
  images: 0,
  imageTier: null,
  megapixels: "0",
  seconds: "0",
  requests: 0,
};

/** A tier label: lowercase letters, digits, ".", "_" and "-"; 1–40 long. */
export const IMAGE_TIER_PATTERN = /^[a-z0-9][a-z0-9._-]{0,39}$/;

/** Largest megapixel or second count `numeric(14, 6)` holds. */
export const MAX_DECIMAL_UNITS = 99_999_999.999999;

const wholeUnits = z.number().int().nonnegative().max(2_147_483_647);

/** A non-negative amount with at most 6 decimals, as an exact string. */
const decimalUnits = z
  .number()
  .nonnegative()
  .max(MAX_DECIMAL_UNITS)
  .refine((value) => Number(value.toFixed(6)) === value, {
    message: "must have at most 6 decimal places",
  })
  .transform((value) => microsToDecimal(BigInt(Math.round(value * 1e6))));

/**
 * The `units` object of a usage record. Strict: only these units, and no
 * cost, since every cost comes from a dated rate.
 */
export const unitsPayloadSchema = z
  .object({
    images: wholeUnits.default(0),
    imageTier: z
      .string()
      .regex(IMAGE_TIER_PATTERN, {
        message:
          "imageTier is 1-40 lowercase letters, digits, '.', '_' or '-', e.g. 1024x1024-hd",
      })
      .optional(),
    megapixels: decimalUnits.default("0.000000"),
    seconds: decimalUnits.default("0.000000"),
    requests: wholeUnits.default(0),
  })
  .strict()
  .refine((units) => units.imageTier === undefined || units.images > 0, {
    path: ["imageTier"],
    message: "imageTier needs images",
  })
  .transform((units): UnitUsage => ({
    ...units,
    imageTier: units.imageTier ?? null,
  }));

/** One unit to price: how much was used, in millionths of a unit. */
export interface UnitQuantity {
  unit: UsageUnit;
  /** "" unless the unit is "image" and a tier was given. */
  imageTier: string;
  quantityMicros: bigint;
}

/** The units a record used, without the zero ones. */
export function unitQuantities(units: UnitUsage | undefined): UnitQuantity[] {
  if (!units) return [];
  const all: UnitQuantity[] = [
    {
      unit: "image",
      imageTier: units.imageTier ?? "",
      quantityMicros: BigInt(units.images) * 1_000_000n,
    },
    {
      unit: "megapixel",
      imageTier: "",
      quantityMicros: toMicros(units.megapixels),
    },
    { unit: "second", imageTier: "", quantityMicros: toMicros(units.seconds) },
    {
      unit: "request",
      imageTier: "",
      quantityMicros: BigInt(units.requests) * 1_000_000n,
    },
  ];
  return all.filter((q) => q.quantityMicros > 0n);
}

/** Whether a record used any unit priced per unit. */
export function hasUnits(units: UnitUsage | undefined): boolean {
  return unitQuantities(units).length > 0;
}

/**
 * The exact cost of units at their rates, in micro-dollars. Each term is
 * millionths of a unit × micro-dollars per unit, so the sum is exact; it's
 * rounded once, half up, like token costs.
 */
export function unitCostMicros(
  priced: readonly { quantityMicros: bigint; rateUsd: string }[],
): bigint {
  let picos = 0n;
  for (const { quantityMicros, rateUsd } of priced) {
    if (quantityMicros < 0n) throw new RangeError("quantity must be >= 0");
    const rate = toMicros(rateUsd);
    if (rate < 0n) throw new RangeError("rate must be >= 0");
    picos += quantityMicros * rate;
  }
  return (picos * 2n + 1_000_000n) / 2_000_000n;
}

/** The stored unit columns of an event, back as units to price. */
export function unitsFromEvent(event: {
  imageCount: number;
  imageTier: string | null;
  megapixels: string;
  computeSeconds: string;
  requestUnits: number;
}): UnitUsage {
  return {
    images: event.imageCount,
    imageTier: event.imageTier,
    megapixels: event.megapixels,
    seconds: event.computeSeconds,
    requests: event.requestUnits,
  };
}

/** The `usage_events` columns for a record's units. */
export function unitColumns(units: UnitUsage | undefined) {
  const u = units ?? NO_UNITS;
  return {
    imageCount: u.images,
    imageTier: u.images > 0 ? u.imageTier : null,
    megapixels: u.megapixels,
    computeSeconds: u.seconds,
    requestUnits: u.requests,
  };
}

/** Whether two records used the same units (for idempotent retries). */
export function sameUnits(
  a: UnitUsage | undefined,
  b: UnitUsage | undefined,
): boolean {
  const x = a ?? NO_UNITS;
  const y = b ?? NO_UNITS;
  return (
    x.images === y.images &&
    (x.images === 0 || (x.imageTier ?? null) === (y.imageTier ?? null)) &&
    toMicros(x.megapixels) === toMicros(y.megapixels) &&
    toMicros(x.seconds) === toMicros(y.seconds) &&
    x.requests === y.requests
  );
}

/** A short label for the usage list, e.g. "2 images · 1024x1024-hd". */
export function describeUnits(units: UnitUsage): string[] {
  const parts: string[] = [];
  const trim = (d: string) => d.replace(/\.?0+$/, "");
  if (units.images > 0) {
    parts.push(
      `${units.images} image${units.images === 1 ? "" : "s"}` +
        (units.imageTier ? ` · ${units.imageTier}` : ""),
    );
  }
  if (toMicros(units.megapixels) > 0n)
    parts.push(`${trim(units.megapixels)} MP`);
  if (toMicros(units.seconds) > 0n) parts.push(`${trim(units.seconds)} s`);
  if (units.requests > 0) {
    parts.push(`${units.requests} request${units.requests === 1 ? "" : "s"}`);
  }
  return parts;
}
