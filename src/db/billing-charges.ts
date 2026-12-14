import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { TablesRelationalConfig } from "drizzle-orm/relations";
import type { AuditEntry } from "@/lib/audit";
import {
  chargedEntry,
  monthLabel,
  monthStart,
  monthlyCharges,
  nextMonth,
  parseSignedDecimal,
  type MonthlyCharges,
} from "@/lib/billing";
import { microsToDecimal } from "@/lib/budget";
import { audited, type AuditActor } from "./audit";
import { planForMonth } from "./billing-plans";
import {
  billingCustomers,
  billingLedgerEntries,
  billingSubscriptions,
  projects,
  usageEvents,
  type BillingCustomer,
  type BillingLedgerEntry,
} from "./schema";

type Database = Pick<
  PgDatabase<PgQueryResultHKT>,
  "select" | "insert" | "transaction"
>;
type Change<T> = { result: T; entry: AuditEntry | null };

/**
 * Any database that can run a transaction: generic, so both the app's
 * schema-aware database and the plain ones the CLI and tests use fit.
 */
type Transactional<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
> = Pick<PgDatabase<TQueryResult, TFullSchema, TSchema>, "transaction">;

export interface MonthUsage {
  /** The AI API cost of the customer's priced usage in the month. */
  costMicros: bigint;
  requests: number;
  /** Requests still waiting for a price, which would make the cost short. */
  unpriced: number;
}

/**
 * A customer's usage in the UTC month starting `month`: their
 * `customerId` across every project in the customer's organization.
 */
export async function usageForMonth(
  db: Pick<Database, "select">,
  customer: Pick<BillingCustomer, "externalId" | "organizationId">,
  month: string,
): Promise<MonthUsage> {
  const [row] = await db
    .select({
      cost: sql<string>`coalesce(sum(${usageEvents.costUsd}), 0)::text`,
      requests: sql<number>`count(*)::int`,
      unpriced: sql<number>`count(*) filter (where ${usageEvents.pricingStatus} = 'unpriced')::int`,
    })
    .from(usageEvents)
    .innerJoin(projects, eq(projects.id, usageEvents.projectId))
    .where(
      and(
        eq(projects.organizationId, customer.organizationId),
        eq(usageEvents.customerId, customer.externalId),
        gte(usageEvents.occurredAt, new Date(`${month}T00:00:00Z`)),
        lt(usageEvents.occurredAt, new Date(`${nextMonth(month)}T00:00:00Z`)),
      ),
    );
  return {
    costMicros: parseSignedDecimal(row.cost),
    requests: row.requests,
    unpriced: row.unpriced,
  };
}

export type ChargeResult =
  | {
      ok: true;
      /** False when the month had already been charged; nothing new. */
      posted: boolean;
      /**
       * The entry posted is a true-up: usage recorded after the month was
       * charged, billed for the difference.
       */
      trueUp: boolean;
      /**
       * The month's usage charge was reversed, so usage recorded since is
       * left for staff to bill by hand rather than trued up.
       */
      reversed: boolean;
      planSlug: string;
      usage: MonthUsage;
      charges: MonthlyCharges;
      entries: BillingLedgerEntry[];
    }
  | { ok: false; error: "open_month" | "no_plan" }
  | { ok: false; error: "unpriced_usage"; unpriced: number };

const CHARGE_KINDS = ["plan_fee", "usage_charge"] as const;
const USAGE_KINDS = ["usage_charge", "usage_true_up"] as const;

/**
 * Posts a customer's charges for a finished UTC month on the plan they
 * were on: the monthly fee, and usage beyond the allowance at the plan's
 * multiplier. A month is charged once: once it has either entry, running
 * again returns them, unless usage recorded since has raised what the
 * month owes, when it posts the difference once as a `usage_true_up`.
 * Refused while any of the month's usage is unpriced, so a customer is
 * never billed on a cost that's short.
 */
export function chargeMonth<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
>(
  db: Transactional<TQueryResult, TFullSchema, TSchema>,
  actor: AuditActor,
  customer: BillingCustomer,
  month: string,
  now: Date = new Date(),
): Promise<ChargeResult> {
  return audited(db, actor, async (tx): Promise<Change<ChargeResult>> => {
    if (month >= monthStart(now)) {
      return { result: { ok: false, error: "open_month" }, entry: null };
    }
    // One charge run per customer at a time.
    await tx
      .select({ id: billingCustomers.id })
      .from(billingCustomers)
      .where(eq(billingCustomers.id, customer.id))
      .for("update");

    const on = await planForMonth(tx, customer, month);
    if (!on) return { result: { ok: false, error: "no_plan" }, entry: null };
    const usage = await usageForMonth(tx, customer, month);
    if (usage.unpriced > 0) {
      return {
        result: {
          ok: false,
          error: "unpriced_usage",
          unpriced: usage.unpriced,
        },
        entry: null,
      };
    }
    const charges = monthlyCharges(on.plan, usage.costMicros);

    const existing = await tx
      .select()
      .from(billingLedgerEntries)
      .where(
        and(
          eq(billingLedgerEntries.organizationId, customer.organizationId),
          eq(billingLedgerEntries.customerId, customer.id),
          eq(billingLedgerEntries.period, month),
          inArray(billingLedgerEntries.kind, [...CHARGE_KINDS]),
        ),
      )
      .orderBy(asc(billingLedgerEntries.kind));
    if (existing.length > 0) {
      const trueUp = await postTrueUp(tx, actor, customer, month, {
        planId: existing[0].planId ?? on.plan.id,
        planSlug: on.plan.slug,
        usage,
        charges,
      });
      return {
        result: {
          ok: true,
          posted: trueUp.entry !== null,
          trueUp: trueUp.entry !== null,
          reversed: trueUp.reversed,
          planSlug: on.plan.slug,
          usage,
          charges,
          entries: trueUp.entry ? [trueUp.entry] : existing,
        },
        entry: trueUp.entry
          ? {
              action: "billing.usage_trued_up",
              target: customer.externalId,
              details: {
                month: monthLabel(month),
                plan: on.plan.slug,
                usageUsd: trueUp.entry.amountUsd,
                usageCostUsd: microsToDecimal(usage.costMicros),
                billedBeforeUsd: microsToDecimal(trueUp.billedMicros),
              },
              organizationId: customer.organizationId,
            }
          : null,
      };
    }

    const label = monthLabel(month);
    const common = {
      organizationId: customer.organizationId,
      customerId: customer.id,
      period: month,
      planId: on.plan.id,
      createdBy: actor.label,
    };
    const values = [];
    if (charges.feeMicros > 0n) {
      values.push({
        ...common,
        kind: "plan_fee" as const,
        amountUsd: microsToDecimal(charges.feeMicros),
        description: `${on.plan.name} plan, ${label}`,
      });
    }
    if (charges.billableUsageMicros > 0n) {
      values.push({
        ...common,
        kind: "usage_charge" as const,
        amountUsd: microsToDecimal(charges.billableUsageMicros),
        usageCostUsd: microsToDecimal(usage.costMicros),
        description: `Usage, ${label}: $${microsToDecimal(usage.costMicros)} AI API cost x ${on.plan.usageMultiplier} = $${microsToDecimal(charges.usageChargeMicros)}, less $${microsToDecimal(charges.includedMicros)} included`,
      });
    }
    const entries =
      values.length > 0
        ? await tx.insert(billingLedgerEntries).values(values).returning()
        : [];
    const amount = (kind: (typeof CHARGE_KINDS)[number]) =>
      entries.find((e) => e.kind === kind)?.amountUsd ?? null;
    return {
      result: {
        ok: true,
        posted: entries.length > 0,
        trueUp: false,
        reversed: false,
        planSlug: on.plan.slug,
        usage,
        charges,
        entries,
      },
      entry:
        entries.length > 0
          ? chargedEntry({
              customerExternalId: customer.externalId,
              period: month,
              planSlug: on.plan.slug,
              feeUsd: amount("plan_fee"),
              usageUsd: amount("usage_charge"),
              usageCostUsd: microsToDecimal(usage.costMicros),
              organizationId: customer.organizationId,
            })
          : null,
    };
  });
}

/**
 * For a month already charged: posts what its usage now owes beyond what
 * its usage entries billed, if anything, as one `usage_true_up`. Its
 * entry key names the usage cost it's based on, so the same usage is
 * never billed twice. Nothing is posted if the month's usage charge was
 * reversed, since staff have taken that month over: `reversed` says
 * there is late usage they haven't billed. Runs under the caller's
 * lock on the customer.
 */
async function postTrueUp(
  tx: Pick<PgDatabase<PgQueryResultHKT>, "select" | "insert">,
  actor: AuditActor,
  customer: BillingCustomer,
  month: string,
  basis: {
    planId: string;
    planSlug: string;
    usage: MonthUsage;
    charges: MonthlyCharges;
  },
): Promise<{
  entry: BillingLedgerEntry | null;
  billedMicros: bigint;
  reversed: boolean;
}> {
  const billed = await tx
    .select({
      id: billingLedgerEntries.id,
      amountUsd: billingLedgerEntries.amountUsd,
    })
    .from(billingLedgerEntries)
    .where(
      and(
        eq(billingLedgerEntries.organizationId, customer.organizationId),
        eq(billingLedgerEntries.customerId, customer.id),
        eq(billingLedgerEntries.period, month),
        inArray(billingLedgerEntries.kind, [...USAGE_KINDS]),
      ),
    );
  const billedMicros = billed.reduce(
    (sum, e) => sum + parseSignedDecimal(e.amountUsd),
    0n,
  );
  const dueMicros = basis.charges.billableUsageMicros - billedMicros;
  if (dueMicros <= 0n) return { entry: null, billedMicros, reversed: false };
  if (billed.length > 0) {
    const [reversal] = await tx
      .select({ id: billingLedgerEntries.id })
      .from(billingLedgerEntries)
      .where(
        inArray(
          billingLedgerEntries.reversesEntryId,
          billed.map((e) => e.id),
        ),
      )
      .limit(1);
    if (reversal) return { entry: null, billedMicros, reversed: true };
  }

  const label = monthLabel(month);
  const cost = microsToDecimal(basis.usage.costMicros);
  const [entry] = await tx
    .insert(billingLedgerEntries)
    .values({
      organizationId: customer.organizationId,
      customerId: customer.id,
      kind: "usage_true_up",
      amountUsd: microsToDecimal(dueMicros),
      usageCostUsd: cost,
      period: month,
      planId: basis.planId,
      entryKey: `usage-true-up:${customer.id}:${month}:${cost}`,
      description: `Usage recorded after ${label} was charged: ${cost} AI API cost in total, ${microsToDecimal(basis.charges.billableUsageMicros)} billable, less ${microsToDecimal(billedMicros)} already charged`,
      createdBy: actor.label,
    })
    .returning();
  return { entry, billedMicros, reversed: false };
}

/** Customers on a plan in the month, to charge them all. */
export function customersOnPlans(
  db: Pick<PgDatabase<PgQueryResultHKT>, "selectDistinct">,
  scope: { organizationId: string },
  month: string,
): Promise<BillingCustomer[]> {
  return db
    .selectDistinct({
      id: billingCustomers.id,
      organizationId: billingCustomers.organizationId,
      externalId: billingCustomers.externalId,
      name: billingCustomers.name,
      email: billingCustomers.email,
      createdAt: billingCustomers.createdAt,
    })
    .from(billingCustomers)
    .innerJoin(
      billingSubscriptions,
      eq(billingSubscriptions.customerId, billingCustomers.id),
    )
    .where(
      and(
        eq(billingCustomers.organizationId, scope.organizationId),
        lte(billingSubscriptions.startsOn, month),
        or(
          isNull(billingSubscriptions.endsOn),
          sql`${billingSubscriptions.endsOn} > ${month}`,
        ),
      ),
    )
    .orderBy(asc(billingCustomers.externalId));
}
