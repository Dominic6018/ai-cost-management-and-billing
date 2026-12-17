import "dotenv/config";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { parseEnv } from "@/lib/env";
import { spendWindows } from "@/lib/spend";
import { endReservation, reserveBudget } from "../budget-reservations";
import { projects } from "../schema";

const USAGE = `Usage:
  npm run bench:reservations [-- --events 0,100000,500000] [--samples 200] [--covering]

Times POST /api/budget/reserve's database work (reserveBudget) against a
project holding the given numbers of this month's usage events, and prints
EXPLAIN (ANALYZE, BUFFERS) for the month's spend, as the budget check
reads it from usage_spend_rollups. Each size gets a
fresh project, deleted afterwards with everything it made.

--covering also creates covering indexes (cost_usd included) for the run,
then drops them, to measure that option.

It writes hundreds of thousands of rows, so it only runs against a database
on this machine (localhost), never a shared or production one.`;

const COVERING = [
  `create index bench_cov_month on usage_events (project_id, occurred_at) include (cost_usd)`,
  `create index bench_cov_run on usage_events (project_id, run_id) include (cost_usd)`,
  `create index bench_cov_customer on usage_events (project_id, customer_id, occurred_at) include (cost_usd)`,
];
const DROP_COVERING = `drop index if exists bench_cov_month, bench_cov_run, bench_cov_customer`;

function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

async function main() {
  const { values } = parseArgs({
    options: {
      events: { type: "string", default: "0,100000,500000" },
      samples: { type: "string", default: "200" },
      covering: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const url = parseEnv().DATABASE_URL;
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host)) {
    throw new Error(
      `Refusing to run against ${host}: the benchmark only runs on a local database.`,
    );
  }
  const sizes = values.events.split(",").map((s) => Number(s.trim()));
  const samples = Number(values.samples);
  if (sizes.some((n) => !Number.isInteger(n) || n < 0) || !(samples > 0)) {
    throw new Error("--events takes whole numbers, --samples one above 0");
  }

  const client = postgres(url, { max: 4, onnotice: () => {} });
  const db = drizzle(client);
  try {
    if (values.covering) {
      await client.unsafe(DROP_COVERING);
      for (const statement of COVERING) await client.unsafe(statement);
    }
    console.log(
      `| Events this month | Median | p95 | Mean | Indexes |\n| --: | --: | --: | --: | --- |`,
    );
    const plans: string[] = [];
    for (const size of sizes) {
      const [project] = await db
        .insert(projects)
        .values({
          name: "Reservation benchmark",
          slug: `bench-${randomUUID()}`,
          monthlyBudgetUsd: "1000000.00",
          runBudgetUsd: "1000000.00",
        })
        .returning();
      try {
        const now = new Date();
        const monthStart = spendWindows(now).month;
        // Spread over this month so far: 5,000 runs and 200 customers.
        await client`
          insert into usage_events (project_id, provider, model, input_tokens,
            output_tokens, cost_usd, occurred_at, run_id, customer_id)
          select ${project.id}::uuid, 'other', 'bench-model', 1000, 100,
            (1 + (i % 997)) / 100000.0,
            ${monthStart.toISOString()}::timestamptz
              + (${now.getTime() - monthStart.getTime()} * (i::float8 / greatest(${size}, 1))) * interval '1 millisecond',
            'run_' || (i % 5000), 'cus_' || (i % 200)
          from generate_series(1, ${size}) as i`;
        // Fresh statistics and visibility map, as autovacuum would give.
        await client.unsafe(`vacuum analyze usage_events`);

        const reserve = async (key: string) => {
          const started = performance.now();
          const result = await reserveBudget(db, project.id, {
            reservationId: key,
            estimateMicros: 10_000n,
            ttlSeconds: 600,
            runId: "run_1",
            customerId: "cus_1",
          });
          const ms = performance.now() - started;
          if (!result.ok || !result.reservation) {
            throw new Error(`reservation ${key} wasn't held`);
          }
          await endReservation(db, {
            projectId: project.id,
            reservationId: key,
            status: "released",
          });
          return ms;
        };
        for (let i = 0; i < 20; i++) await reserve(`warm-${i}`);
        const times: number[] = [];
        for (let i = 0; i < samples; i++) times.push(await reserve(`s-${i}`));
        times.sort((a, b) => a - b);
        const mean = times.reduce((a, b) => a + b, 0) / times.length;
        const fmt = (ms: number) => `${ms.toFixed(1)} ms`;
        console.log(
          `| ${size.toLocaleString("en-US")} | ${fmt(percentile(times, 0.5))} | ${fmt(percentile(times, 0.95))} | ${fmt(mean)} | ${values.covering ? "covering" : "existing"} |`,
        );

        const plan = await client.unsafe(
          `explain (analyze, buffers, costs off)
           select coalesce(sum(cost_usd), 0) from usage_spend_rollups
           where project_id = $1 and month >= $2::date`,
          [project.id, monthStart.toISOString().slice(0, 10)],
        );
        plans.push(
          `-- ${size.toLocaleString("en-US")} events: month's spend sum\n` +
            plan.map((row) => row["QUERY PLAN"]).join("\n"),
        );
      } finally {
        // Cascades to the project's usage and reservations.
        await db.delete(projects).where(eq(projects.id, project.id));
      }
    }
    console.log(`\n${plans.join("\n\n")}`);
  } finally {
    if (values.covering) await client.unsafe(DROP_COVERING);
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
