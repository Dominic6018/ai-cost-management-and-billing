/**
 * The video's demo agency, built with the app's own functions in an
 * organization of its own: three customers on a $1,000 retainer, with last
 * month's AI cost of $150, $400 and $1,350, this month's usage so far,
 * completed tasks, and last month billed. Illustrative data only.
 *
 * Run from the repository root against a LOCAL database, never Neon:
 *   DATABASE_URL=postgres://postgres@localhost:5434/agency_video \
 *     npx tsx marketing/agency-video/seed/agency.ts
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import postgres from "postgres";
import { monthStart, parseSignedDecimal } from "@/lib/billing";
import { parseUsagePayload } from "@/lib/usage";
import { revenueReport } from "@/lib/revenue";
import { formatStatementUsd } from "@/lib/portal";
import type { AuditActor } from "@/db/audit";
import { createBillingCustomer } from "@/db/billing";
import { chargeMonth } from "@/db/billing-charges";
import { changePlan, createBillingPlan } from "@/db/billing-plans";
import { createOrganization } from "@/db/organizations";
import { recordOutcome } from "@/db/outcomes";
import { getRevenueInputs } from "@/db/revenue";
import { organizations, projects } from "@/db/schema";
import { recordUsage } from "@/db/usage";
import { AGENCY } from "../src/data/agency";

const url = process.env.DATABASE_URL ?? "";
if (!/@localhost:|@127\.0\.0\.1:/.test(url)) {
  throw new Error("Refusing to run: DATABASE_URL must be a local database.");
}

/** Token counts that cost exactly $1.00 at the seed prices, per model. */
const DOLLAR = {
  "gpt-4.1": {
    provider: "openai",
    inputTokens: 100_000,
    outputTokens: 100_000,
  },
  "claude-sonnet-5-5": {
    provider: "anthropic",
    inputTokens: 100_000,
    outputTokens: 80_000,
  },
  "gemini-2.5-pro": {
    provider: "google",
    inputTokens: 160_000,
    outputTokens: 80_000,
  },
} as const;
type Model = keyof typeof DOLLAR;

const client = postgres(url, { max: 1, onnotice: () => {} });
const db = drizzle(client);
const now = new Date(process.env.AGENCY_NOW ?? Date.now());
const thisMonth = monthStart(now);
const lastMonth = monthStart(
  new Date(new Date(`${thisMonth}T00:00:00Z`).getTime() - 86_400_000),
);
const lastMonthStart = new Date(`${lastMonth}T00:00:00Z`);
const thisMonthStart = new Date(`${thisMonth}T00:00:00Z`);
const DAY = 86_400_000;

let sequence = 0;
async function spend(
  projectId: string,
  customerId: string,
  feature: string,
  model: Model,
  at: Date,
  runId: string,
) {
  const { provider, ...tokens } = DOLLAR[model];
  const parsed = parseUsagePayload(
    {
      provider,
      model,
      ...tokens,
      requestId: `agency-${++sequence}`,
      customerId,
      feature,
      runId,
      occurredAt: at.toISOString(),
    },
    now,
  );
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.fieldErrors));
  const recorded = await recordUsage(db, { ...parsed.usage, projectId });
  if (!recorded.ok || recorded.event.costUsd === null) {
    throw new Error(`${model} has no price: run npm run db:seed first.`);
  }
  if (parseSignedDecimal(recorded.event.costUsd) !== 1_000_000n) {
    throw new Error(`${model} no longer costs $1.00 per unit here.`);
  }
}

/** Spreads `count` dollars of a model over days [first, last), at even hours. */
async function spread(
  projectId: string,
  customerId: string,
  feature: string,
  model: Model,
  count: number,
  from: Date,
  days: number,
  skipDay?: number,
) {
  const usable = [...Array(days).keys()].filter((d) => d !== skipDay);
  for (let i = 0; i < count; i++) {
    const day = usable[i % usable.length];
    const hour = 8 + ((i * 7) % 12);
    const at = new Date(from.getTime() + day * DAY + hour * 3_600_000);
    await spend(
      projectId,
      customerId,
      feature,
      model,
      at,
      `${customerId}-run-${Math.floor(i / 9) + 1}`,
    );
  }
}

async function main() {
  const [existing] = await db
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, AGENCY.slug));
  if (existing) throw new Error(`${AGENCY.slug} exists: use a fresh database.`);

  const created = await createOrganization(db, {
    name: AGENCY.name,
    slug: AGENCY.slug,
  });
  if (!created.ok) throw new Error("Couldn't create the organization.");
  const organizationId = created.organization.id;
  const actor: AuditActor = {
    userId: null,
    label: "video seed",
    organizationId,
  };
  const [project] = await db
    .insert(projects)
    .values({
      organizationId,
      name: AGENCY.project.name,
      slug: AGENCY.project.slug,
      monthlyBudgetUsd: AGENCY.project.monthlyBudgetUsd,
      runBudgetUsd: AGENCY.project.runBudgetUsd,
      runMaxSteps: AGENCY.project.runMaxSteps,
      breakerMode: "enforce",
      breakerWindowSeconds: 300,
      breakerMaxWindowRequests: AGENCY.project.breakerMaxWindowRequests,
      breakerCooldownSeconds: 600,
    })
    .returning({ id: projects.id });

  const plan = await createBillingPlan(db, actor, {
    organizationId,
    slug: "retainer",
    name: "Retainer",
    monthlyFeeMicros: 1_000_000_000n,
    // The retainer covers the work; AI cost isn't passed through.
    includedUsageMicros: 1_000_000_000_000n,
    usageMultiplier: "1.0000",
    monthlyUsageLimitMicros: BigInt(AGENCY.monthlyUsageLimitUsd) * 1_000_000n,
  });
  if (!plan.ok) throw new Error("Couldn't create the plan.");

  for (const spec of AGENCY.customers) {
    const added = await createBillingCustomer(db, actor, {
      organizationId,
      externalId: spec.id,
      name: spec.name,
      email: `billing+${spec.id}@example.com`,
    });
    if (!added.ok) throw new Error(`Couldn't add ${spec.id}.`);
    const subscribed = await changePlan(
      db,
      actor,
      added.customer,
      plan.plan,
      lastMonth,
      lastMonthStart,
    );
    if (!subscribed.ok) throw new Error(subscribed.error);

    // Last month's usage, by model. The reconciliation day is left out of
    // the spread and filled exactly below.
    const reconcileDay = AGENCY.reconciliation.day - 1;
    for (const [model, count] of Object.entries(spec.lastMonthByModel)) {
      const isReconciled =
        spec.id === AGENCY.reconciliation.customerId &&
        model === AGENCY.reconciliation.model;
      const onDay = isReconciled ? AGENCY.reconciliation.internalUsd : 0;
      await spread(
        project.id,
        spec.id,
        spec.feature,
        model as Model,
        count - onDay,
        lastMonthStart,
        30,
        isReconciled ? reconcileDay : undefined,
      );
      for (let i = 0; i < onDay; i++) {
        const at = new Date(
          lastMonthStart.getTime() +
            reconcileDay * DAY +
            (6 + (i % 14)) * 3_600_000,
        );
        await spend(
          project.id,
          spec.id,
          spec.feature,
          model as Model,
          at,
          `${spec.id}-recon-${i}`,
        );
      }
    }
    // This month so far.
    const daysSoFar = Math.max(
      1,
      Math.floor((now.getTime() - thisMonthStart.getTime()) / DAY),
    );
    await spread(
      project.id,
      spec.id,
      spec.feature,
      "gpt-4.1",
      spec.perDayThisMonth * daysSoFar,
      thisMonthStart,
      daysSoFar,
    );

    // Tasks the agents completed last month.
    await recordOutcome(db, {
      projectId: project.id,
      name: AGENCY.outcomeName,
      count: spec.tasksCompletedLastMonth,
      occurredAt: new Date(lastMonthStart.getTime() + 20 * DAY),
      customerId: spec.id,
      feature: spec.feature,
    });

    const charged = await chargeMonth(
      db,
      actor,
      added.customer,
      lastMonth,
      new Date(`${thisMonth}T01:00:00Z`),
    );
    if (!charged.ok)
      throw new Error(`Couldn't charge ${spec.id}: ${charged.error}`);
  }

  const report = revenueReport(
    await getRevenueInputs(db, { organizationId }, lastMonth),
  );
  for (const row of report.rows) {
    console.log(
      `${row.name ?? row.customerId}: revenue ${formatStatementUsd(row.revenueMicros)}, AI cost ${formatStatementUsd(row.costMicros)}`,
    );
  }
  console.log(`project ${project.id} in ${AGENCY.slug}, billed ${lastMonth}`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  })
  .finally(() => client.end());
