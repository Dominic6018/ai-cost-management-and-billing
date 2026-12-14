import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { listProjects } from "@/db/projects";
import { listBreakers } from "@/db/circuit-breakers";
import { listRunStops } from "@/db/run-stops";
import { organizationScope } from "@/db/scope";
import { getSpendOverview } from "@/db/spend";
import { budgetStatus, budgetUtilization } from "@/lib/budget";
import { budgetRunOut, describeRunOut } from "@/lib/run-out";
import { formatUsd } from "@/lib/cost";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { BudgetAlerts } from "../budget-alerts";
import { BudgetStatusBadge } from "../budget-status";
import { CircuitBreakers } from "./circuit-breakers";
import { StoppedRuns } from "./stopped-runs";

export const metadata: Metadata = { title: "Projects" };

// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const user = await requireUser("/projects");
  const canManage = can(user, "projects:manage");
  const canManageKeys = can(user, "api_keys:manage");
  // One "now" for the sums and the run-out dates, so they agree.
  const now = new Date();
  const [projects, overview, stops, breakers] = await Promise.all([
    listProjects(db, organizationScope(user)),
    getSpendOverview(db, organizationScope(user), now),
    listRunStops(db, organizationScope(user)),
    listBreakers(db, organizationScope(user)),
  ]);
  const monthSpend = new Map(overview.projects.map((p) => [p.id, p.month]));
  const spendOf = new Map(overview.projects.map((p) => [p.id, p]));

  return (
    <DashboardShell user={user} current="/projects">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="page-title">Projects</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canManage && (
            <Link href="/projects/new" className="btn btn-primary px-4 py-2">
              New project
            </Link>
          )}
        </div>
      </header>

      <BudgetAlerts projects={overview.projects} />

      {projects.length === 0 ? (
        <p className="empty-state p-8 text-center text-secondary">
          No projects yet. Create one to start recording usage.
        </p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Name
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Slug
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Monthly budget
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Spent this month
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => (
                <tr
                  key={project.id}
                  className="border-b border-line last:border-0"
                >
                  <td className="px-4 py-3 font-medium">{project.name}</td>
                  <td className="px-4 py-3 font-mono text-secondary">
                    {project.slug}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {project.monthlyBudgetUsd === null ? (
                      <span className="text-muted">No budget</span>
                    ) : (
                      formatUsd(Number(project.monthlyBudgetUsd))
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {(() => {
                      const spent = monthSpend.get(project.id) ?? "0";
                      const utilization = budgetUtilization(
                        spent,
                        project.monthlyBudgetUsd,
                      );
                      const status = budgetStatus(utilization);
                      return (
                        <div className="flex flex-col items-end gap-1">
                          <span>{formatUsd(Number(spent))}</span>
                          <BudgetStatusBadge
                            status={status}
                            overBudget={
                              !utilization.hasBudget || utilization.overBudget
                            }
                          />
                          {(() => {
                            const spend = spendOf.get(project.id);
                            const runOut = budgetRunOut(
                              {
                                monthSpentUsd: spent,
                                budgetUsd: project.monthlyBudgetUsd,
                                paceUsd: spend?.last7FullDays ?? "0",
                                earliestUsageAt: spend?.earliestUsageAt ?? null,
                              },
                              now,
                            );
                            if (
                              runOut.state === "none" ||
                              runOut.state === "over"
                            )
                              return null;
                            return (
                              <span
                                className={`max-w-[16rem] text-xs ${
                                  runOut.state === "runs_out"
                                    ? "font-medium text-danger"
                                    : "text-secondary"
                                }`}
                                data-run-out={runOut.state}
                              >
                                {describeRunOut(runOut, "Budget")}
                              </span>
                            );
                          })()}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-3">
                      {canManageKeys && (
                        <Link
                          href={`/projects/${project.id}/keys`}
                          className="underline"
                          aria-label={`API keys for ${project.name}`}
                        >
                          Keys
                        </Link>
                      )}
                      {canManage && (
                        <Link
                          href={`/projects/${project.id}/edit`}
                          className="underline"
                          aria-label={`Edit ${project.name}`}
                        >
                          Edit
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <CircuitBreakers breakers={breakers} canManage={canManage} />
      <StoppedRuns stops={stops} canManage={canManage} />
    </DashboardShell>
  );
}
