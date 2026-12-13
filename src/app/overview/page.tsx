import type { Metadata } from "next";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { getSpendOverview } from "@/db/spend";
import { getUnpricedSummary } from "@/db/unpriced";
import { organizationScope } from "@/db/scope";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import { formatUsd } from "@/lib/cost";
import {
  forecastOverBudget,
  forecastWithRange,
  MIN_HISTORY_DAYS,
} from "@/lib/forecast";
import { detectSpike, SPIKE_RULES } from "@/lib/spike";
import type { SpendWindow } from "@/lib/spend";
import { BudgetAlerts } from "../budget-alerts";
import { BudgetStatusIcon } from "../budget-status";
import { KpiCard, type KpiIcon } from "../kpi-card";
import { BudgetMeter } from "./budget-meter";
import { UnpricedNotice } from "./unpriced-notice";
import { GettingStarted } from "./getting-started";
import { OnboardingTour } from "./onboarding-tour";
import { hasActiveApiKey } from "@/db/api-keys";

export const metadata: Metadata = {
  title: "Spend overview",
};

export const dynamic = "force-dynamic";

const WINDOWS: { key: SpendWindow; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "month", label: "This month" },
  { key: "last30Days", label: "Last 30 days" },
];

const WINDOW_ICONS: Record<SpendWindow, KpiIcon> = {
  today: "clock",
  month: "calendar",
  last30Days: "coins",
};

const usd = (amount: string) => formatUsd(Number(amount));

const utcDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const utcDay = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});

export default async function OverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string | string[] }>;
}) {
  const user = await requireUser("/overview");
  // Set by the sign-up page, so a brand-new account starts with the tour.
  const welcome = (await searchParams).welcome !== undefined;
  // One "now" for the sums and the forecast, so they agree.
  const now = new Date();
  const scope = organizationScope(user);
  const overview = await getSpendOverview(db, scope, now);
  const { totals, windows } = overview;
  const unpriced = await getUnpricedSummary(db, scope, windows.last30Days);
  const forecastOf = (spend: typeof totals) =>
    forecastWithRange(
      {
        monthSpentUsd: spend.month,
        paceUsd: spend.last7FullDays,
        paceDaysUsd: spend.paceDaysUsd,
        earliestUsageAt: spend.earliestUsageAt,
      },
      now,
    );
  const totalForecast = forecastOf(totals);
  const hasUsage = totals.events > 0;
  // Only the checklist, shown before any usage, needs to know.
  const hasKey = !hasUsage && (await hasActiveApiKey(db, scope));

  return (
    <DashboardShell user={user} current="/overview">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="page-title">Spend overview</h1>
        </div>
        <OnboardingTour welcome={welcome} />
      </header>

      <BudgetAlerts projects={overview.projects} />
      <UnpricedNotice
        summary={unpriced}
        canManagePrices={can(user, "prices:manage")}
      />

      {!hasUsage && (
        <GettingStarted
          firstProjectId={overview.projects[0]?.id ?? null}
          hasApiKey={hasKey}
          hasUsage={hasUsage}
          canManageProjects={can(user, "projects:manage")}
          canManageKeys={can(user, "api_keys:manage")}
        />
      )}

      <section
        aria-label="Total spend"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        data-tour="spend-totals"
      >
        {WINDOWS.map(({ key, label }) => (
          <KpiCard key={key} icon={WINDOW_ICONS[key]} label={label}>
            <p className="kpi-value truncate" data-window={key}>
              {usd(totals[key])}
            </p>
            <p className="text-xs text-muted">
              since {utcDate.format(windows[key])} UTC
            </p>
          </KpiCard>
        ))}
        <KpiCard icon="trend" label="Month-end forecast">
          {totalForecast.enough ? (
            <>
              <p className="kpi-value truncate" data-forecast="total">
                {usd(totalForecast.projectedUsd)}
              </p>
              <p className="text-xs text-muted">
                {usd(totalForecast.lowUsd)} to {usd(totalForecast.highUsd)} · by{" "}
                {utcDay.format(totalForecast.lastDay)} UTC,{" "}
                {totalForecast.daysLeft} days left, at the last 7 days&apos;
                pace
              </p>
            </>
          ) : (
            <>
              <p className="section-title text-secondary" data-forecast="total">
                Not enough data
              </p>
              <p className="text-xs text-muted">
                {totalForecast.historyDays} of {MIN_HISTORY_DAYS} full days of
                usage so far
              </p>
            </>
          )}
        </KpiCard>
      </section>

      {overview.projects.length > 0 && (
        <section aria-labelledby="by-project" className="flex flex-col gap-3">
          <h2 id="by-project" className="section-title">
            By project
          </h2>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Project
                  </th>
                  {WINDOWS.map(({ key, label }) => (
                    <th
                      key={key}
                      scope="col"
                      className="px-4 py-3 text-right font-medium"
                    >
                      {label}
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-3 text-right font-medium">
                    Month-end forecast
                  </th>
                  <th scope="col" className="px-4 py-3 font-medium">
                    Monthly budget
                  </th>
                </tr>
              </thead>
              <tbody>
                {overview.projects.map((project) => {
                  const forecast = forecastOf(project);
                  const flagged =
                    forecast.enough &&
                    forecastOverBudget(
                      project.month,
                      forecast.projectedUsd,
                      project.monthlyBudgetUsd,
                    );
                  const spike = detectSpike(
                    project.today,
                    project.last7FullDays,
                  );
                  return (
                    <tr
                      key={project.id}
                      className="border-b border-line last:border-0"
                    >
                      <td className="px-4 py-3">
                        <span className="font-medium">{project.name}</span>{" "}
                        <span className="font-mono text-xs text-secondary">
                          {project.slug}
                        </span>
                      </td>
                      {WINDOWS.map(({ key }) => (
                        <td
                          key={key}
                          className="px-4 py-3 text-right tabular-nums"
                        >
                          {usd(project[key])}
                          {key === "today" && spike.spike && (
                            <span
                              className="mt-1 flex items-center justify-end gap-1 text-xs"
                              data-testid="spike"
                              title={`Today is at least $${SPIKE_RULES.minimumUsd} and ${SPIKE_RULES.multiplier}× the average daily spend of the last 7 full days (${usd(spike.dailyAverageUsd)} a day)`}
                            >
                              <BudgetStatusIcon status="warning" />
                              Spending spike
                              {spike.multiple !== null &&
                                `, ${spike.multiple.toFixed(1)}× usual`}
                            </span>
                          )}
                        </td>
                      ))}
                      <td
                        className="px-4 py-3 text-right tabular-nums"
                        data-testid="forecast"
                      >
                        {forecast.enough ? (
                          <>
                            {usd(forecast.projectedUsd)}
                            <span className="block text-xs text-muted">
                              {usd(forecast.lowUsd)} to {usd(forecast.highUsd)}
                            </span>
                          </>
                        ) : (
                          <span
                            className="text-xs text-secondary"
                            title={`A forecast needs ${MIN_HISTORY_DAYS} full days of usage history`}
                          >
                            Not enough data ({forecast.historyDays}/
                            {MIN_HISTORY_DAYS} days)
                          </span>
                        )}
                        {flagged && (
                          <span
                            className="mt-1 flex items-center justify-end gap-1 text-xs"
                            title="At the pace of the last 7 full days, this month's spend reaches the budget"
                          >
                            <BudgetStatusIcon status="warning" />
                            Forecast over budget
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <BudgetMeter
                          spentUsd={project.month}
                          budgetUsd={project.monthlyBudgetUsd}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <p className="text-xs text-muted">
        Today and this month start at midnight UTC. Last 30 days is a rolling
        window of 30 × 24 hours. Usage counts by its <code>occurredAt</code>{" "}
        time. The month-end forecast is this month&apos;s spend so far plus the
        average daily spend of the last 7 full UTC days (today left out) for the
        rest of the month; its range uses the quietest and the busiest of those
        days instead. Its horizon is the end of the month (UTC). It needs{" "}
        {MIN_HISTORY_DAYS} full days of usage history, and says &quot;Not enough
        data&quot; until then, rather than averaging over days before the usage
        began. A spending spike is a day of at least{" "}
        {`$${SPIKE_RULES.minimumUsd}`} and at least {SPIKE_RULES.multiplier}×
        that average.
      </p>
    </DashboardShell>
  );
}
