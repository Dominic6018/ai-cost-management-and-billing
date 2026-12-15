import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../dashboard-shell";
import { db } from "@/db";
import { listModelPrices } from "@/db/pricing";
import { listUnitPrices } from "@/db/unit-pricing";
import { DEFAULT_ORGANIZATION_ID } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/roles";
import {
  formatBatchMultiplier,
  formatRate,
  needsRecheck,
  priceHistories,
  STALE_CHECK_DAYS,
  type PriceStatus,
} from "@/lib/prices";
import { UnitPrices } from "./unit-prices";

export const metadata: Metadata = { title: "Prices" };

// Reads the database on every request; never prerender at build time.
export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<PriceStatus, string> = {
  current: "Current",
  scheduled: "Scheduled",
  ended: "Ended",
};

const utcDateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const rate = (value: string | null) =>
  value === null ? "—" : formatRate(value);

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default async function PricesPage() {
  const user = await requireUser("/prices");
  const canManage = can(user, "prices:manage");
  // Who changed a shared price is the install owners' business.
  const showAuthors = user.organizationId === DEFAULT_ORGANIZATION_ID;
  const now = new Date();
  const [tokenPrices, unitPrices] = await Promise.all([
    listModelPrices(db),
    listUnitPrices(db),
  ]);
  const histories = priceHistories(tokenPrices, now);

  return (
    <DashboardShell user={user} current="/prices">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="page-title">Prices</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {canManage && (
            <Link href="/prices/new" className="btn btn-primary px-4 py-2">
              Add price
            </Link>
          )}
        </div>
      </header>

      <p className="max-w-3xl text-sm text-secondary">
        USD per million tokens. Costs are calculated with the price in effect
        when usage occurred, so each model keeps its history. Every price shows
        where it was read and when it was last checked there; a check that is
        missing or more than {STALE_CHECK_DAYS} days old is marked{" "}
        <strong>Recheck</strong>. Add a price when a provider changes its rates,
        or load the bundled prices with <code>npm run db:seed</code>.
      </p>

      {histories.length === 0 ? (
        <p className="empty-state p-8 text-center text-secondary">
          No prices yet. Load the seed prices with <code>npm run db:seed</code>.
        </p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[72rem] text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Model
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Input
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Cached input
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Cache write
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  1-hour / 12-hour cache write
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Output
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Batch
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Web search
                  <span className="block text-xs font-normal text-secondary">
                    per 1,000
                  </span>
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Applies (UTC)
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Source
                </th>
              </tr>
            </thead>
            <tbody>
              {histories.flatMap(({ provider, model, serviceTier, prices }) =>
                prices.map(({ row, status }, index) => {
                  const recheck = needsRecheck(row.checkedOn, now);
                  // Flex and fast prices are listed under their tier.
                  const tier =
                    serviceTier === "standard" ? "" : ` · ${serviceTier}`;
                  return (
                    <tr
                      key={row.id}
                      data-testid="price"
                      data-model={model}
                      data-tier={serviceTier}
                      className="border-b border-line align-top last:border-0"
                    >
                      <td className="px-4 py-3">
                        {index === 0 ? (
                          <>
                            <span className="font-mono">{model}</span>
                            <span className="block text-xs text-secondary">
                              {provider}
                              {tier}
                            </span>
                          </>
                        ) : (
                          <span className="sr-only">
                            {provider} {model}
                            {tier}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            status === "current"
                              ? "badge badge-accent"
                              : status === "scheduled"
                                ? "badge badge-info"
                                : "badge badge-neutral"
                          }
                        >
                          {STATUS_LABELS[status]}
                        </span>
                        {canManage && status !== "ended" && (
                          <Link
                            href={`/prices/${row.id}/end`}
                            className="mt-1 block text-xs text-secondary underline"
                            aria-label={`End the ${model} price from ${utcDateTime.format(row.effectiveFrom)}`}
                          >
                            End
                          </Link>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {rate(row.inputPerMTokUsd)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {rate(row.cachedInputPerMTokUsd)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {rate(row.cacheWritePerMTokUsd)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {rate(row.cacheWrite1hPerMTokUsd)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {rate(row.outputPerMTokUsd)}
                        {row.longContextThresholdTokens !== null && (
                          <span className="block text-xs text-secondary">
                            Over{" "}
                            {row.longContextThresholdTokens.toLocaleString(
                              "en-US",
                            )}{" "}
                            input tokens: {rate(row.longInputPerMTokUsd)} in,{" "}
                            {rate(row.longOutputPerMTokUsd)} out
                          </span>
                        )}
                        {(row.imageInputPerMTokUsd !== null ||
                          row.imageOutputPerMTokUsd !== null) && (
                          <span className="block text-xs text-secondary">
                            Image: {rate(row.imageInputPerMTokUsd)} in,{" "}
                            {row.cachedImageInputPerMTokUsd !== null &&
                              `${rate(row.cachedImageInputPerMTokUsd)} cached, `}
                            {rate(row.imageOutputPerMTokUsd)} out
                          </span>
                        )}
                        {row.audioInputPerMTokUsd !== null && (
                          <span className="block text-xs text-secondary">
                            Audio: {rate(row.audioInputPerMTokUsd)} in,{" "}
                            {row.cachedAudioInputPerMTokUsd !== null &&
                              `${rate(row.cachedAudioInputPerMTokUsd)} cached, `}
                            {rate(row.audioOutputPerMTokUsd)} out
                          </span>
                        )}
                      </td>
                      <td
                        className="px-4 py-3 text-right tabular-nums"
                        title={
                          row.batchMultiplier === null
                            ? "No batch price: batch usage for this model is stored unpriced"
                            : "Batch requests cost this share of every standard rate"
                        }
                      >
                        {formatBatchMultiplier(row.batchMultiplier)}
                      </td>
                      <td
                        className="px-4 py-3 text-right tabular-nums"
                        title={
                          row.webSearchPer1kUsd === null
                            ? "No web search price: usage with searches is stored unpriced"
                            : "Charged per 1,000 web searches, on top of tokens"
                        }
                      >
                        {rate(row.webSearchPer1kUsd)}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        from {utcDateTime.format(row.effectiveFrom)}
                        {row.effectiveTo && (
                          <span className="block">
                            until {utcDateTime.format(row.effectiveTo)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs" data-testid="source">
                        {row.sourceUrl ? (
                          <a
                            href={row.sourceUrl}
                            className="underline"
                            target="_blank"
                            rel="noreferrer"
                          >
                            {hostOf(row.sourceUrl)}
                          </a>
                        ) : (
                          <span className="text-secondary">
                            Source not recorded
                          </span>
                        )}
                        <span className="block text-secondary">
                          {row.checkedOn
                            ? `Checked ${row.checkedOn}`
                            : "Check date not recorded"}
                        </span>
                        {showAuthors && row.recordedByEmail && (
                          <span className="block text-secondary">
                            Added by {row.recordedByEmail}
                          </span>
                        )}
                        {recheck && (
                          <strong className="badge badge-warning mt-1">
                            Recheck
                          </strong>
                        )}
                        {row.endSourceUrl && (
                          <span className="mt-1 block" data-testid="ended">
                            Ended per{" "}
                            <a
                              href={row.endSourceUrl}
                              className="underline"
                              target="_blank"
                              rel="noreferrer"
                            >
                              {hostOf(row.endSourceUrl)}
                            </a>
                            <span className="block text-secondary">
                              Checked {row.endCheckedOn}
                              {showAuthors &&
                                row.endedByEmail &&
                                `, by ${row.endedByEmail}`}
                            </span>
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      )}

      <UnitPrices
        rows={unitPrices}
        now={now}
        canManage={canManage}
        showAuthors={showAuthors}
      />
    </DashboardShell>
  );
}
