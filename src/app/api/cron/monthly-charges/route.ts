import { db } from "@/db";
import { runMonthlyCharges } from "@/db/scheduled-charges";
import { createCronHandler } from "../handler";

// Called daily by Vercel Cron (vercel.json): charges last month to every
// customer on a plan, once, then applies their credit.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = createCronHandler({
  secret: () => process.env.CRON_SECRET,
  run: async () => ({ ...(await runMonthlyCharges(db)) }),
});
