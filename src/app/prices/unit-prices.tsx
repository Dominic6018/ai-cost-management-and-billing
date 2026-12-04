import Link from "next/link";
import type { UnitPriceListEntry } from "@/db/unit-pricing";
import { formatRate, needsRecheck } from "@/lib/prices";
import { UNIT_LABELS } from "@/lib/unit-price-form";

const utcDateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function statusOf(row: UnitPriceListEntry, now: Date) {
  if (row.effectiveFrom.getTime() > now.getTime()) return "Scheduled";
  if (row.effectiveTo && row.effectiveTo.getTime() <= now.getTime()) {
    return "Ended";
  }
  return "Current";
}

/** Per-unit prices (images, megapixels, seconds, requests), dated like token prices. */
export function UnitPrices({
  rows,
  now,
  canManage,
  showAuthors,
}: {
  rows: UnitPriceListEntry[];
  now: Date;
  canManage: boolean;
  showAuthors: boolean;
}) {
  return (
    <section aria-labelledby="unit-prices" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="unit-prices" className="text-xl font-semibold">
          Unit prices
        </h2>
        {canManage && (
          <Link
            href="/prices/units/new"
            className="rounded-md border border-foreground/20 px-4 py-2 text-sm font-medium"
          >
            Add unit price
          </Link>
        )}
      </div>
      <p className="max-w-3xl text-sm text-foreground/70">
        USD per image, megapixel, second or request, for usage that isn&apos;t
        billed in tokens, such as image generation. A per-image price can be for
        one resolution or quality tier. Usage with a unit that has no price here
        is kept as unpriced until one is added.
      </p>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-foreground/20 p-6 text-center text-sm text-foreground/70">
          No unit prices yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-foreground/10">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead className="border-b border-foreground/10 text-foreground/60">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">
                  Model
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Unit
                </th>
                <th scope="col" className="px-4 py-3 font-medium">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  Rate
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
              {rows.map((row) => {
                const status = statusOf(row, now);
                const tier =
                  row.serviceTier === "standard" ? "" : ` · ${row.serviceTier}`;
                return (
                  <tr
                    key={row.id}
                    data-testid="unit-price"
                    className="border-b border-foreground/10 align-top last:border-0"
                  >
                    <td className="px-4 py-3">
                      <span className="font-mono">{row.model}</span>
                      <span className="block text-xs text-foreground/60">
                        {row.provider}
                        {tier}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {UNIT_LABELS[row.unit]}
                      {row.imageTier && (
                        <span className="block font-mono text-xs text-foreground/60">
                          {row.imageTier}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          status === "Current"
                            ? "font-medium"
                            : "text-foreground/60"
                        }
                      >
                        {status}
                      </span>
                      {canManage && status !== "Ended" && (
                        <Link
                          href={`/prices/units/${row.id}/end`}
                          className="block text-xs underline"
                          aria-label={`End the ${row.model} ${UNIT_LABELS[row.unit]} price from ${utcDateTime.format(row.effectiveFrom)}`}
                        >
                          End
                        </Link>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatRate(row.rateUsd)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      from {utcDateTime.format(row.effectiveFrom)}
                      {row.effectiveTo && (
                        <span className="block">
                          until {utcDateTime.format(row.effectiveTo)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <a
                        href={row.sourceUrl}
                        className="underline"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {hostOf(row.sourceUrl)}
                      </a>
                      <span className="block text-foreground/60">
                        Checked {row.checkedOn}
                      </span>
                      {showAuthors && row.recordedByEmail && (
                        <span className="block text-foreground/60">
                          Added by {row.recordedByEmail}
                        </span>
                      )}
                      {needsRecheck(row.checkedOn, now) && (
                        <strong className="block">Recheck</strong>
                      )}
                      {row.endSourceUrl && (
                        <span className="mt-1 block">
                          Ended per{" "}
                          <a
                            href={row.endSourceUrl}
                            className="underline"
                            target="_blank"
                            rel="noreferrer"
                          >
                            {hostOf(row.endSourceUrl)}
                          </a>
                          <span className="block text-foreground/60">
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
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
