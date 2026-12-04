import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { listBillingPlans } from "@/db/billing-plans";
import { organizationScope } from "@/db/scope";
import { requireUser } from "@/lib/auth";
import {
  includedAiCostMicros,
  monthStart,
  monthlyCharges,
  parseSignedDecimal,
} from "@/lib/billing";
import type { BillingPlan } from "@/db/schema";
import { formatStatementUsd } from "@/lib/portal";
import { can } from "@/lib/roles";
import { addPlanAction } from "./actions";
import { PlanForm } from "./plan-form";

export const metadata: Metadata = {
  title: "Plans",
};

// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

const usd = (decimal: string) =>
  formatStatementUsd(parseSignedDecimal(decimal));

/** "1.2500" reads as "× 1.25". */
const multiple = (multiplier: string) => `× ${Number(multiplier)}`;

/** What the included usage covers, in your AI cost. */
function coverage(plan: BillingPlan): string {
  const covered = includedAiCostMicros(plan);
  return covered === null
    ? "Usage isn't charged"
    : `covers ${formatStatementUsd(covered)} of your AI cost`;
}

/**
 * A worked bill for the plan, computed as month end computes it: for a
 * customer whose AI cost is twice what the included usage covers (or $10
 * when it covers nothing), so the example goes beyond the allowance.
 */
function example(plan: BillingPlan): string {
  const covered = includedAiCostMicros(plan);
  const cost = covered ? covered * 2n : 10_000_000n;
  const charges = monthlyCharges(plan, cost);
  const bill = charges.feeMicros + charges.billableUsageMicros;
  return `AI cost ${formatStatementUsd(cost)} → bill ${formatStatementUsd(bill)}`;
}

export default async function PlansPage() {
  const user = await requireUser("/plans");
  const canManage = can(user, "billing:manage");
  const plans = await listBillingPlans(
    db,
    organizationScope(user),
    monthStart(new Date()),
  );

  return (
    <DashboardShell user={user} current="/plans">
      <div className="flex flex-col gap-2">
        <h1 className="page-title">Plans</h1>
        <p className="max-w-2xl text-sm text-secondary">
          What each customer pays: a monthly fee, the usage it includes, and a
          price for usage beyond that, as a multiple of its AI API cost.
          Customers are charged by month; choose each one&apos;s plan on the{" "}
          <Link href="/customers" className="underline">
            customers
          </Link>{" "}
          page.
        </p>
        <p className="max-w-2xl text-sm text-secondary">
          Included usage is measured at the usage price, as customers see it, so
          it covers less of your AI cost: $30 included at × 1.5 covers $20 of AI
          cost. A customer whose AI cost stays within that pays only the fee.
          Customers never see your AI cost or the multiplier.
        </p>
      </div>

      {canManage && <PlanForm action={addPlanAction} />}

      {plans.length === 0 ? (
        <p className="empty-state p-8 text-center text-secondary">
          No plans yet.
          {!canManage && " An admin can add them here."}
        </p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Plan
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Monthly fee
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Included usage
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Usage price
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Usage limit
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Customers this month
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Example
                </th>
              </tr>
            </thead>
            <tbody>
              {plans.map(({ plan, customers }) => (
                <tr
                  key={plan.id}
                  className="border-b border-line last:border-0"
                >
                  <td className="px-4 py-3">
                    {plan.name}{" "}
                    <span className="text-secondary">{plan.slug}</span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {usd(plan.monthlyFeeUsd)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {usd(plan.includedUsageUsd)}
                    <span className="block text-xs text-secondary">
                      {coverage(plan)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {`AI API cost ${multiple(plan.usageMultiplier)}`}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {plan.monthlyUsageLimitUsd === null ? (
                      <span className="text-secondary">None</span>
                    ) : (
                      usd(plan.monthlyUsageLimitUsd)
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {customers}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-secondary tabular-nums">
                    {example(plan)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardShell>
  );
}
