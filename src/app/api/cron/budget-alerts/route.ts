import { db } from "@/db";
import {
  runBudgetAlerts,
  runSpendSignalAlerts,
} from "@/db/budget-notifications";
import { runCircuitAlerts } from "@/db/circuit-alerts";
import { runCustomerLimitAlerts } from "@/db/customer-limit-alerts";
import { alertRouting } from "@/db/alert-routing";
import { parseAlertConfig } from "@/lib/budget-notifications";
import { createCronHandler } from "../handler";

// Called by Vercel Cron (vercel.json): sends budget, forecast and spike
// notifications, and customer usage-limit warnings, each once, as
// `npm run budget-alerts` does.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = createCronHandler({
  secret: () => process.env.CRON_SECRET,
  run: async () => {
    const config = parseAlertConfig(process.env);
    if (!(await alertRouting(db, config)).any) {
      return {
        checked: 0,
        note: "No destinations: set a BUDGET_ALERT_* webhook, Slack or email, or choose alert recipients on /team with a mail server set up",
      };
    }
    const options = { config };
    const results = [
      ...(await runBudgetAlerts(db, options)),
      ...(await runSpendSignalAlerts(db, options)),
      ...(await runCustomerLimitAlerts(db, options)),
      ...(await runCircuitAlerts(db, options)),
    ];
    return {
      checked: results.length,
      sent: results.filter((r) => r.outcome === "sent").length,
      failed: results.filter((r) => r.outcome === "failed").length,
    };
  },
});
