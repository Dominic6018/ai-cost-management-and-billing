import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { listBillingPlans } from "@/db/billing-plans";
import { organizationScope } from "@/db/scope";
import { requireUser } from "@/lib/auth";
import { monthStart, parseSignedDecimal } from "@/lib/billing";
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
        <h1 className="text-3xl font-semibold tracking-tight">Plans</h1>
        <p className="max-w-2xl text-sm text-foreground/70">
          What each customer pays: a monthly fee, the usage it includes, and a
          price for usage beyond that, as a multiple of its AI API cost.
          Customers are charged by month; choose each one&apos;s plan on the{" "}
          <Link href="/customers" className="underline">
            customers
          </Link>{" "}
          page.
        </p>
      </div>

      {canManage && <PlanForm action={addPlanAction} />}

      {plans.length === 0 ? (
        <p className="rounded-lg border border-dashed border-foreground/20 p-8 text-center text-foreground/70">
          No plans yet.
          {!canManage && " An admin can add them here."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-foreground/10">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-foreground/10 text-foreground/60">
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
              </tr>
            </thead>
            <tbody>
              {plans.map(({ plan, customers }) => (
                <tr
                  key={plan.id}
                  className="border-b border-foreground/10 last:border-0"
                >
                  <td className="px-4 py-3">
                    {plan.name}{" "}
                    <span className="text-foreground/60">{plan.slug}</span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {usd(plan.monthlyFeeUsd)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {usd(plan.includedUsageUsd)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {`AI API cost ${multiple(plan.usageMultiplier)}`}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {plan.monthlyUsageLimitUsd === null ? (
                      <span className="text-foreground/60">None</span>
                    ) : (
                      usd(plan.monthlyUsageLimitUsd)
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {customers}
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
