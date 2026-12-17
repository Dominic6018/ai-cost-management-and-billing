import { asc } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { TablesRelationalConfig } from "drizzle-orm/relations";
import { finishedMonths } from "@/lib/month-end";
import type { AuditActor } from "./audit";
import { chargeMonth, customersOnPlans } from "./billing-charges";
import { applyCredits } from "./billing-credits";
import { organizations } from "./schema";

/** Who the audit log says made a scheduled change. */
export const SCHEDULED_JOB_LABEL = "scheduled job";

export interface MonthlyChargesSummary {
  /** The month charged, e.g. "2026-10-01". */
  month: string;
  charged: number;
  alreadyCharged: number;
  /** Customers billed for usage recorded after the month was charged. */
  trueUps: number;
  /** Customers held back because some of the month's usage has no price. */
  heldForUnpricedUsage: number;
  creditApplied: number;
  /**
   * Customers whose charge or credit failed with an error. The run goes
   * on with the others; the next run tries them again.
   */
  failed: Array<{ organizationId: string; customerId: string; error: string }>;
}

/**
 * Charges last month to every customer on a plan, in every organization,
 * then applies their credit: what `npm run billing -- charge` does for one
 * organization. Safe to run every day: a month is charged once per
 * customer, so later runs only charge those held back before, once their
 * usage is priced, and bill usage recorded since a month was charged.
 * A customer whose charge fails is reported in `failed` and logged, and
 * the others are still charged.
 */
export async function runMonthlyCharges<
  TQueryResult extends PgQueryResultHKT,
  TFullSchema extends Record<string, unknown>,
  TSchema extends TablesRelationalConfig,
>(
  db: Pick<
    PgDatabase<TQueryResult, TFullSchema, TSchema>,
    "select" | "selectDistinct" | "transaction"
  >,
  now: Date = new Date(),
): Promise<MonthlyChargesSummary> {
  const month = `${finishedMonths(now, 1)[0]}-01`;
  const summary: MonthlyChargesSummary = {
    month,
    charged: 0,
    alreadyCharged: 0,
    trueUps: 0,
    heldForUnpricedUsage: 0,
    creditApplied: 0,
    failed: [],
  };
  const orgs = await db
    .select({ id: organizations.id })
    .from(organizations)
    .orderBy(asc(organizations.id));
  for (const { id } of orgs) {
    const actor: AuditActor = {
      userId: null,
      label: SCHEDULED_JOB_LABEL,
      organizationId: id,
    };
    for (const customer of await customersOnPlans(
      db,
      { organizationId: id },
      month,
    )) {
      try {
        const result = await chargeMonth(db, actor, customer, month, now);
        if (!result.ok) {
          if (result.error === "unpriced_usage") {
            summary.heldForUnpricedUsage++;
          }
          continue;
        }
        if (result.trueUp) summary.trueUps++;
        else if (result.posted) summary.charged++;
        else summary.alreadyCharged++;
        const credit = await applyCredits(db, actor, customer, now);
        if (credit.appliedMicros > 0n) summary.creditApplied++;
      } catch (error) {
        // Each charge and credit is its own transaction, so a failure
        // leaves nothing half-done; the next run retries it.
        const message = error instanceof Error ? error.message : String(error);
        console.error(
          `Monthly charge failed for customer ${customer.externalId} in organization ${id}: ${message}`,
        );
        summary.failed.push({
          organizationId: id,
          customerId: customer.externalId,
          error: message,
        });
      }
    }
  }
  return summary;
}
