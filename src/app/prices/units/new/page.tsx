import type { Metadata } from "next";
import Link from "next/link";
import { DashboardShell } from "../../../dashboard-shell";
import { requirePermission } from "@/lib/auth";
import { addUnitPriceAction } from "../../actions";
import { UnitPriceForm } from "../../unit-price-form";

export const metadata: Metadata = {
  title: "Add a unit price",
};

export const dynamic = "force-dynamic";

export default async function NewUnitPricePage() {
  const user = await requirePermission("prices:manage", "/prices/units/new");

  return (
    <DashboardShell user={user} current="/prices">
      <div className="flex max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-1">
          <Link href="/prices" className="text-sm text-foreground/60 underline">
            Prices
          </Link>
          <h1 className="text-3xl font-semibold tracking-tight">
            Add a unit price
          </h1>
        </div>
        <p className="max-w-2xl text-sm text-foreground/70">
          A USD rate per image, megapixel, second or request, copied exactly
          from the provider&apos;s pricing page. A new rate ends the earlier one
          for the same model, unit and image tier where it starts. Usage already
          recorded keeps its cost; unpriced usage can be priced from the
          overview.
        </p>
        <UnitPriceForm action={addUnitPriceAction} />
      </div>
    </DashboardShell>
  );
}
