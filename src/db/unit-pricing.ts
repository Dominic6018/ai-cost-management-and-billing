import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  lt,
  lte,
  or,
} from "drizzle-orm";
import {
  alias,
  type PgDatabase,
  type PgQueryResultHKT,
} from "drizzle-orm/pg-core";
import { isUuid } from "@/lib/ids";
import type { EndPriceInput } from "@/lib/price-end-form";
import type { UnitPriceInput } from "@/lib/unit-price-form";
import type { UnitQuantity } from "@/lib/units";
import {
  modelUnitPricing,
  users,
  type ModelUnitPricing,
  type PriceTier,
  type UsageUnit,
} from "./schema";

type Provider = ModelUnitPricing["provider"];
type Database = Pick<PgDatabase<PgQueryResultHKT>, "select">;

/** The fields needed to pick the unit price in effect at a time. */
interface UnitPriceRow {
  unit: UsageUnit;
  imageTier: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

/**
 * Picks the rate in effect at `at` for one unit and tier from a model's
 * unit price history. Ranges are half-open, as for token prices: from is
 * inclusive, to exclusive. If ranges overlap, the latest start wins.
 */
export function selectEffectiveUnitPrice<Row extends UnitPriceRow>(
  rows: readonly Row[],
  unit: UsageUnit,
  imageTier: string,
  at: Date,
): Row | undefined {
  const time = at.getTime();
  let best: Row | undefined;
  for (const row of rows) {
    if (
      row.unit === unit &&
      row.imageTier === imageTier &&
      row.effectiveFrom.getTime() <= time &&
      (row.effectiveTo === null || row.effectiveTo.getTime() > time) &&
      (best === undefined ||
        row.effectiveFrom.getTime() > best.effectiveFrom.getTime())
    ) {
      best = row;
    }
  }
  return best;
}

export interface UnitPricingLookup {
  provider: Provider;
  model: string;
  at: Date;
  serviceTier?: PriceTier;
  quantities: readonly UnitQuantity[];
}

export type UnitPricingResult =
  | {
      found: true;
      priced: {
        quantityMicros: bigint;
        rateUsd: string;
        row: ModelUnitPricing;
      }[];
    }
  | { found: false; missing: UnitQuantity[] };

/**
 * Finds the rate in effect at `at` for every unit a record used. One
 * query; any unit without a rate makes the whole lookup miss, so a record
 * is never part priced.
 */
export async function findEffectiveUnitPrices(
  db: Database,
  {
    provider,
    model,
    at,
    serviceTier = "standard",
    quantities,
  }: UnitPricingLookup,
): Promise<UnitPricingResult> {
  if (quantities.length === 0) return { found: true, priced: [] };
  const candidates = await db
    .select()
    .from(modelUnitPricing)
    .where(
      and(
        eq(modelUnitPricing.provider, provider),
        eq(modelUnitPricing.model, model),
        eq(modelUnitPricing.serviceTier, serviceTier),
        inArray(
          modelUnitPricing.unit,
          quantities.map((q) => q.unit),
        ),
        lte(modelUnitPricing.effectiveFrom, at),
      ),
    );

  const priced: Extract<UnitPricingResult, { found: true }>["priced"] = [];
  const missing: UnitQuantity[] = [];
  for (const quantity of quantities) {
    const row = selectEffectiveUnitPrice(
      candidates,
      quantity.unit,
      quantity.imageTier,
      at,
    );
    if (row) {
      priced.push({
        quantityMicros: quantity.quantityMicros,
        rateUsd: row.rateUsd,
        row,
      });
    } else {
      missing.push(quantity);
    }
  }
  return missing.length > 0
    ? { found: false, missing }
    : { found: true, priced };
}

/** A unit price row for the list, with who added and ended it. */
export type UnitPriceListEntry = ModelUnitPricing & {
  recordedByEmail: string | null;
  endedByEmail: string | null;
};

const recorder = alias(users, "recorder");
const ender = alias(users, "ender");

/** Every unit price row, newest first within each model, unit and tier. */
export async function listUnitPrices(
  db: Database,
): Promise<UnitPriceListEntry[]> {
  const rows = await db
    .select({
      price: modelUnitPricing,
      recordedByEmail: recorder.email,
      endedByEmail: ender.email,
    })
    .from(modelUnitPricing)
    .leftJoin(recorder, eq(recorder.id, modelUnitPricing.recordedBy))
    .leftJoin(ender, eq(ender.id, modelUnitPricing.endedBy))
    .orderBy(
      asc(modelUnitPricing.provider),
      asc(modelUnitPricing.model),
      asc(modelUnitPricing.unit),
      asc(modelUnitPricing.imageTier),
      desc(modelUnitPricing.effectiveFrom),
    );
  return rows.map(({ price, recordedByEmail, endedByEmail }) => ({
    ...price,
    recordedByEmail,
    endedByEmail,
  }));
}

const UNIQUE_VIOLATION = "23505";
const INVALID_TEXT_REPRESENTATION = "22P02";

function pgErrorCode(error: unknown): string | undefined {
  const cause = (error as { cause?: unknown })?.cause ?? error;
  const code = (cause as { code?: unknown })?.code;
  return typeof code === "string" ? code : undefined;
}

export type AddUnitPriceResult =
  | { ok: true; price: ModelUnitPricing; ended: number }
  | { ok: false; error: "duplicate_start" };

/**
 * Adds a unit price, like `addModelPrice`: in one transaction, earlier
 * rates for the same model, tier, unit and image tier end where it starts,
 * and it ends where any later scheduled rate starts. Recorded usage keeps
 * its stored cost.
 */
export async function addUnitPrice<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
>(
  db: Pick<PgDatabase<TQueryResult, TFullSchema>, "transaction">,
  input: UnitPriceInput,
  recordedBy: string,
): Promise<AddUnitPriceResult> {
  const sameKey = and(
    eq(modelUnitPricing.provider, input.provider),
    eq(modelUnitPricing.model, input.model),
    eq(modelUnitPricing.serviceTier, input.serviceTier),
    eq(modelUnitPricing.unit, input.unit),
    eq(modelUnitPricing.imageTier, input.imageTier),
  );
  try {
    return await db.transaction(async (tx) => {
      const [next] = await tx
        .select({ effectiveFrom: modelUnitPricing.effectiveFrom })
        .from(modelUnitPricing)
        .where(
          and(sameKey, gt(modelUnitPricing.effectiveFrom, input.effectiveFrom)),
        )
        .orderBy(asc(modelUnitPricing.effectiveFrom))
        .limit(1);

      const ended = await tx
        .update(modelUnitPricing)
        .set({ effectiveTo: input.effectiveFrom })
        .where(
          and(
            sameKey,
            lt(modelUnitPricing.effectiveFrom, input.effectiveFrom),
            or(
              isNull(modelUnitPricing.effectiveTo),
              gt(modelUnitPricing.effectiveTo, input.effectiveFrom),
            ),
          ),
        )
        .returning({ id: modelUnitPricing.id });

      const [price] = await tx
        .insert(modelUnitPricing)
        .values({
          ...input,
          effectiveTo: next?.effectiveFrom ?? null,
          recordedBy,
        })
        .returning();
      return { ok: true as const, price, ended: ended.length };
    });
  } catch (error) {
    if (pgErrorCode(error) === UNIQUE_VIOLATION) {
      return { ok: false, error: "duplicate_start" };
    }
    throw error;
  }
}

/** One unit price by id; undefined for unknown or malformed ids. */
export async function getUnitPrice(
  db: Database,
  id: string,
): Promise<ModelUnitPricing | undefined> {
  if (!isUuid(id)) return undefined;
  try {
    const [price] = await db
      .select()
      .from(modelUnitPricing)
      .where(eq(modelUnitPricing.id, id));
    return price;
  } catch (error) {
    if (pgErrorCode(error) === INVALID_TEXT_REPRESENTATION) return undefined;
    throw error;
  }
}

export type EndUnitPriceResult =
  | { ok: true; price: ModelUnitPricing }
  | { ok: false; error: "not_found" | "invalid_end" };

/**
 * Ends a unit price without a replacement, recording where that was read,
 * when and by whom. It can only shorten a price, in one conditional update.
 */
export async function endUnitPrice(
  db: Pick<PgDatabase<PgQueryResultHKT>, "select" | "update">,
  id: string,
  input: EndPriceInput,
  endedBy: string,
): Promise<EndUnitPriceResult> {
  if (!isUuid(id)) return { ok: false, error: "not_found" };
  const [price] = await db
    .update(modelUnitPricing)
    .set({
      effectiveTo: input.endsAt,
      endSourceUrl: input.sourceUrl,
      endCheckedOn: input.checkedOn,
      endedBy,
    })
    .where(
      and(
        eq(modelUnitPricing.id, id),
        lt(modelUnitPricing.effectiveFrom, input.endsAt),
        or(
          isNull(modelUnitPricing.effectiveTo),
          gt(modelUnitPricing.effectiveTo, input.endsAt),
        ),
      ),
    )
    .returning();
  if (price) return { ok: true, price };
  return (await getUnitPrice(db, id))
    ? { ok: false, error: "invalid_end" }
    : { ok: false, error: "not_found" };
}
