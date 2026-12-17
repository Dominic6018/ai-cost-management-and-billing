import "dotenv/config";
import { parseArgs } from "node:util";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { parseEnv } from "@/lib/env";
import { rollupDifferences } from "../usage-rollups";

const USAGE = `Usage:
  npm run rollup:check [-- --project <id>]

Compares usage_spend_rollups, the monthly totals budget checks read, with
the usage they add up, to the micro-dollar, and lists every project, month
and customer that differs. Exits with 1 if any does. It reads every usage
event, so run it when the database is quiet.`;

// Checks the rollups in the database in DATABASE_URL.
async function main() {
  const { values } = parseArgs({
    options: {
      project: { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const client = postgres(parseEnv().DATABASE_URL, {
    max: 1,
    onnotice: () => {},
  });
  try {
    const differences = await rollupDifferences(drizzle(client), {
      projectId: values.project,
    });
    if (differences.length === 0) {
      console.log("Rollups match the usage they add up.");
      return;
    }
    console.log(`${differences.length} rollup(s) differ from their usage:`);
    for (const d of differences) {
      console.log(
        `- project ${d.projectId}, ${d.month.slice(0, 7)}, customer ${d.customerId || "(none)"}: usage $${d.sourceUsd} in ${d.sourceEvents} event(s), rollup $${d.rollupUsd} in ${d.rollupEvents}`,
      );
    }
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
