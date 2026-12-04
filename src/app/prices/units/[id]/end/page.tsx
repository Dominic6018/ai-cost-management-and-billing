import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DashboardShell } from "../../../../dashboard-shell";
import { db } from "@/db";
import { getUnitPrice } from "@/db/unit-pricing";
import { requirePermission } from "@/lib/auth";
import { formatRate } from "@/lib/prices";
import { UNIT_LABELS } from "@/lib/unit-price-form";
import { endUnitPriceAction } from "../../../actions";
import { EndPriceForm } from "../../../end-price-form";

export const metadata: Metadata = {
  title: "End a unit price",
};

export const dynamic = "force-dynamic";

const utcDateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export default async function EndUnitPricePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requirePermission(
    "prices:manage",
    `/prices/units/${id}/end`,
  );
  const price = await getUnitPrice(db, id);
  if (!price) notFound();

  return (
    <DashboardShell user={user} current="/prices">
      <div className="flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-1">
          <Link href="/prices" className="text-sm text-foreground/60 underline">
            Prices
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight">
            End the unit price for{" "}
            <span className="font-mono">{price.model}</span>
          </h1>
        </div>
        <p className="max-w-2xl text-sm text-foreground/70">
          {price.provider}: {formatRate(price.rateUsd)}{" "}
          {UNIT_LABELS[price.unit]}
          {price.imageTier && ` (${price.imageTier})`}, from{" "}
          {utcDateTime.format(price.effectiveFrom)} UTC
          {price.effectiveTo
            ? ` until ${utcDateTime.format(price.effectiveTo)} UTC`
            : ", with no end"}
          . To change the rate, add a new unit price instead. After the end,
          usage with this unit is kept as unpriced. Recorded usage keeps its
          cost.
        </p>
        <EndPriceForm action={endUnitPriceAction.bind(null, price.id)} />
      </div>
    </DashboardShell>
  );
}
