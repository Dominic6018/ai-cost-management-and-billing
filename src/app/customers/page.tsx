import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { listBillingCustomers } from "@/db/billing";
import { listBillingPlans, plansByCustomer } from "@/db/billing-plans";
import { organizationScope } from "@/db/scope";
import { requireUser } from "@/lib/auth";
import { monthStart } from "@/lib/billing";
import { planChangeMonths } from "@/lib/billing-plan-form";
import { formatStatementUsd } from "@/lib/portal";
import { can } from "@/lib/roles";
import {
  addCustomerAction,
  setCustomerEmailAction,
  setCustomerPlanAction,
} from "./actions";
import { CustomerForm } from "./customer-form";
import { CustomerEmailForm } from "./email-form";
import { CustomerPlanForm } from "./plan-form";

export const metadata: Metadata = {
  title: "Customers",
};

// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const user = await requireUser("/customers");
  const scope = organizationScope(user);
  const canManage = can(user, "billing:manage");
  const now = new Date();
  const [customers, plans, allPlans] = await Promise.all([
    listBillingCustomers(db, scope),
    plansByCustomer(
      db,
      { organizationId: user.organizationId },
      monthStart(now),
    ),
    listBillingPlans(db, scope, monthStart(now)),
  ]);
  const planOptions = allPlans.map(({ plan }) => ({
    slug: plan.slug,
    name: plan.name,
  }));
  const months = planChangeMonths(now);

  return (
    <DashboardShell user={user} current="/customers">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Customers</h1>
        <p className="max-w-2xl text-sm text-foreground/70">
          The customers you bill for their AI usage. Each one is matched to
          their usage by its customer ID, the <code>customerId</code> your app
          sends. A balance is what they owe now: positive when they owe you,
          negative when you owe them. See{" "}
          <Link href="/revenue" className="underline">
            revenue
          </Link>{" "}
          for what each one earns against what their usage costs.
        </p>
      </div>

      {canManage && <CustomerForm action={addCustomerAction} />}

      {customers.length === 0 ? (
        <p className="rounded-lg border border-dashed border-foreground/20 p-8 text-center text-foreground/70">
          No billing customers yet.
          {!canManage && " An admin can add them here."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-foreground/10">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-foreground/10 text-foreground/60">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Customer
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Invoice email
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Plan this month
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Balance
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Entries
                </th>
              </tr>
            </thead>
            <tbody>
              {customers.map(({ customer, balanceMicros, entries }) => {
                const plan = plans.get(customer.id);
                return (
                  <tr
                    key={customer.id}
                    className="border-b border-foreground/10 last:border-0"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/customers/${customer.id}`}
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {customer.name}
                      </Link>{" "}
                      <span className="text-foreground/60">
                        {customer.externalId}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {canManage ? (
                        <CustomerEmailForm
                          action={setCustomerEmailAction.bind(
                            null,
                            customer.id,
                          )}
                          customer={customer.externalId}
                          email={customer.email}
                        />
                      ) : (
                        (customer.email ?? (
                          <span className="text-foreground/60">None</span>
                        ))
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {canManage && planOptions.length > 0 ? (
                        <CustomerPlanForm
                          action={setCustomerPlanAction.bind(null, customer.id)}
                          customer={customer.externalId}
                          current={plan?.slug ?? null}
                          plans={planOptions}
                          months={months}
                        />
                      ) : plan ? (
                        plan.name
                      ) : (
                        <span className="text-foreground/60">
                          No plan
                          {canManage && (
                            <>
                              {" · "}
                              <Link href="/plans" className="underline">
                                add a plan
                              </Link>
                            </>
                          )}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatStatementUsd(balanceMicros)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {entries}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </DashboardShell>
  );
}
