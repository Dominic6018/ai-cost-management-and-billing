import "dotenv/config";
import { parseArgs } from "node:util";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { parseAlertConfig } from "@/lib/budget-notifications";
import { BUDGET_THRESHOLDS } from "@/lib/budget";
import { parseEnv } from "@/lib/env";
import {
  runBudgetAlerts,
  runSpendSignalAlerts,
  type SignalResult,
} from "../budget-notifications";
import { alertRouting } from "../alert-routing";
import { runCircuitAlerts } from "../circuit-alerts";
import { organizations } from "../schema";
import { runCustomerLimitAlerts } from "../customer-limit-alerts";

/** One line describing a forecast or spike notification. */
function describeSignal({ alert }: SignalResult): string {
  if (alert.kind === "forecast") {
    return `forecast over budget, $${alert.projectedUsd} projected of $${alert.budgetUsd} by ${alert.lastDay}`;
  }
  const multiple =
    alert.multiple === null
      ? "after an idle week"
      : `${alert.multiple.toFixed(1)}x usual`;
  return `spike on ${alert.period}, $${alert.todayUsd} today (${multiple})`;
}

const USAGE = `Usage:
  npm run budget-alerts [-- --dry-run]

Checks this month's (UTC) spend against each project's monthly budget and
notifies when a project reaches 80% or 100% of it: once per project,
threshold and destination each month. It also sends the overview's early
warnings: a month-end forecast over budget (once per project and month)
and a spending spike today (once per project and UTC day). It also tells
you when a customer reaches 80% of their plan's monthly usage limit, and
when they reach it (once per customer, threshold and month). Run it on a
schedule, e.g. every 15 minutes from cron; running it again sends nothing
new. It exits with status 1 if a delivery failed, which the next run
retries.

Options:
  --dry-run   Show what would be sent, without sending or recording it

Each organization's alerts are also emailed to the accounts its admins
choose on /team, from SMTP_URL and EMAIL_FROM (or the BUDGET_ALERT_ ones
below). The destinations below get the default organization's alerts only.

Environment (at least one destination, or alert recipients):
  BUDGET_ALERT_WEBHOOK_URL         POST a JSON event to this URL
  BUDGET_ALERT_WEBHOOK_SECRET      Sign it (HMAC-SHA256, 16+ characters)
  BUDGET_ALERT_SLACK_WEBHOOK_URL   A Slack incoming webhook URL
  BUDGET_ALERT_SMTP_URL            Email, with the next two:
                                   smtp(s)://user:password@host:port
  BUDGET_ALERT_EMAIL_FROM          The sender's address
  BUDGET_ALERT_EMAIL_TO            Recipients, separated by commas`;

async function main() {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const config = parseAlertConfig(process.env);

  const client = postgres(parseEnv().DATABASE_URL, {
    max: 1,
    onnotice: () => {},
  });
  try {
    const db = drizzle(client);
    const routing = await alertRouting(db, config);
    if (!routing.any) {
      throw new Error(
        `Set a webhook, Slack or email destination, or a mail server for organizations' alert recipients.\n\n${USAGE}`,
      );
    }
    if (values["dry-run"] && routing.recipients.size > 0) {
      const slugs = new Map(
        (
          await db
            .select({ id: organizations.id, slug: organizations.slug })
            .from(organizations)
        ).map((o) => [o.id, o.slug]),
      );
      for (const [organizationId, emails] of routing.recipients) {
        console.log(
          `team_email for ${slugs.get(organizationId) ?? organizationId}: ${emails.join(", ")}`,
        );
      }
    }
    const options = { config, dryRun: values["dry-run"] };
    const results = await runBudgetAlerts(db, options);
    const signals = await runSpendSignalAlerts(db, options);
    const limits = await runCustomerLimitAlerts(db, options);
    const circuits = await runCircuitAlerts(db, options);
    for (const { alert, channel, outcome, error } of results) {
      const used = alert.usedPercent ?? "over a zero budget";
      console.log(
        `${outcome.padEnd(12)} ${channel.padEnd(10)} ${alert.project.slug}: ${alert.thresholdPercent}% threshold, ${used} of $${alert.budgetUsd}${error ? ` (${error})` : ""}`,
      );
    }
    for (const signal of signals) {
      const { channel, outcome, error } = signal;
      console.log(
        `${outcome.padEnd(12)} ${channel.padEnd(10)} ${signal.alert.project.slug}: ${describeSignal(signal)}${error ? ` (${error})` : ""}`,
      );
    }
    for (const { alert, channel, outcome, error } of limits) {
      console.log(
        `${outcome.padEnd(12)} ${channel.padEnd(10)} customer ${alert.customer.externalId}: ${alert.thresholdPercent}% of the ${alert.plan.slug} plan's usage limit, ${alert.usedPercent} of $${alert.limitUsd}${error ? ` (${error})` : ""}`,
      );
    }
    for (const { alert, channel, outcome, error } of circuits) {
      const { breaker, project } = alert;
      const scope =
        breaker.scope === "project"
          ? "whole project"
          : `${breaker.scope} ${breaker.scopeKey}`;
      console.log(
        `${outcome.padEnd(12)} ${channel.padEnd(10)} ${project.slug}: circuit breaker opened for ${scope} (${breaker.reasons.join(", ")})${error ? ` (${error})` : ""}`,
      );
    }
    const all = [...results, ...signals, ...limits, ...circuits];
    const failed = all.filter((r) => r.outcome === "failed").length;
    console.log(
      all.length === 0
        ? `Nothing to send: no project is at ${BUDGET_THRESHOLDS.warningPercent}% of its budget, forecast over it, or spiking today, and no customer is at ${BUDGET_THRESHOLDS.warningPercent}% of their plan's usage limit.`
        : `${all.length} notification(s) checked, ${failed} failed.`,
    );
    if (failed > 0) process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
