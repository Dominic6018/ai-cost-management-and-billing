import Link from "next/link";
import type { CustomerForecastInputs } from "@/db/customer-forecast";
import { forecastWithRange, MIN_HISTORY_DAYS } from "@/lib/forecast";
import { formatUsd } from "@/lib/cost";
import { budgetRunOut, describeRunOut } from "@/lib/run-out";

/** Rounded to the cent for reading; the exact amount is on hover. */
const usd = (decimal: string) => formatUsd(Number(decimal));
function Amount({ usd: decimal }: { usd: string }) {
  return <span title={`${decimal}`}>{usd(decimal)}</span>;
}

/**
 * This month's AI API cost per customer, its month-end forecast and, for
 * a customer on a plan with a usage limit, when the limit runs out at the
 * current pace. The same method as the overview's forecast.
 */
export function CustomerForecasts({
  inputs,
  names,
  now,
}: {
  inputs: CustomerForecastInputs[];
  /** Billing customers' names and page ids, by customer ID. */
  names: Map<string, { name: string; id: string }>;
  now: Date;
}) {
  return (
    <section
      aria-labelledby="forecasts-heading"
      className="flex flex-col gap-3"
      data-testid="customer-forecasts"
    >
      <h2 id="forecasts-heading" className="text-lg font-semibold">
        This month&apos;s AI API cost and forecast
      </h2>
      <p className="max-w-3xl text-sm text-secondary">
        What each customer&apos;s usage has cost this UTC month, and the
        month-end forecast: the spend so far plus the average of the last{" "}
        {MIN_HISTORY_DAYS} full days for the days left, with the range from the
        quietest and busiest of those days. A plan&apos;s usage limit is dated
        when that pace reaches it before the month ends. A customer with less
        than {MIN_HISTORY_DAYS} days of usage has no forecast yet.
      </p>
      {inputs.length === 0 ? (
        <p className="text-secondary">
          No usage with a customer ID in the last 30 days.
        </p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Customer
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  This month
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Month-end forecast
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Usage limit
                </th>
              </tr>
            </thead>
            <tbody>
              {inputs.map((row) => {
                const forecast = forecastWithRange(
                  {
                    monthSpentUsd: row.month,
                    paceUsd: row.last7FullDays,
                    paceDaysUsd: row.paceDaysUsd,
                    earliestUsageAt: row.earliestUsageAt,
                  },
                  now,
                );
                const runOut = budgetRunOut(
                  {
                    monthSpentUsd: row.month,
                    budgetUsd: row.limitUsd,
                    paceUsd: row.last7FullDays,
                    earliestUsageAt: row.earliestUsageAt,
                  },
                  now,
                );
                const billing = names.get(row.customerId);
                return (
                  <tr
                    key={row.customerId}
                    className="border-b border-line last:border-0"
                    data-customer={row.customerId}
                  >
                    <td className="px-4 py-3">
                      {billing ? (
                        <Link
                          href={`/customers/${billing.id}`}
                          className="underline"
                        >
                          {billing.name}
                        </Link>
                      ) : (
                        <span>{row.customerId}</span>
                      )}{" "}
                      <span className="text-secondary">
                        {billing ? row.customerId : "(not a billing customer)"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <Amount usd={row.month} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {forecast.enough ? (
                        <>
                          <Amount usd={forecast.projectedUsd} />
                          <span className="block text-xs text-secondary">
                            {usd(forecast.lowUsd)} to {usd(forecast.highUsd)}
                          </span>
                        </>
                      ) : (
                        <span className="text-secondary">
                          Not enough data ({forecast.historyDays} of{" "}
                          {MIN_HISTORY_DAYS} days)
                        </span>
                      )}
                    </td>
                    <td
                      className={`px-4 py-3 ${
                        runOut.state === "over" || runOut.state === "runs_out"
                          ? "font-medium text-danger"
                          : "text-secondary"
                      }`}
                    >
                      {row.planSlug === null
                        ? "No plan this month"
                        : row.limitUsd === null
                          ? `No usage limit on ${row.planSlug}`
                          : `${describeRunOut(
                              runOut,
                              `Usage limit (${row.planSlug}, ${usd(row.limitUsd)})`,
                            )}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
