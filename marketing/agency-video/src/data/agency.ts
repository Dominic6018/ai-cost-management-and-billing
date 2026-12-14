/**
 * The one illustrative dataset behind the whole video, and behind the demo
 * database its product screens are captured from (seed/agency.ts). Change
 * a figure here and both follow.
 */

export const AGENCY = {
  name: "Demo Agency",
  slug: "demo-agency",
  project: {
    name: "Client automations",
    slug: "client-automations",
    monthlyBudgetUsd: "2500.00",
    /** Each agent run may spend at most this much. */
    runBudgetUsd: "10.00",
    runMaxSteps: 40,
    /** Reservations per run in five minutes before the breaker opens. */
    breakerMaxWindowRequests: 12,
  },
  /** Each customer's plan: the most AI cost it may use in a month. */
  monthlyUsageLimitUsd: 1500,
  outcomeName: "task_completed",
  customers: [
    {
      id: "customer-a",
      name: "Customer A",
      feature: "support-agent",
      revenueUsd: 1000,
      lastMonthByModel: { "gpt-4.1": 150 },
      perDayThisMonth: 5,
      tasksCompletedLastMonth: 1500,
    },
    {
      id: "customer-b",
      name: "Customer B",
      feature: "lead-qualifier",
      revenueUsd: 1000,
      lastMonthByModel: { "gemini-2.5-pro": 250, "gpt-4.1": 150 },
      perDayThisMonth: 13,
      tasksCompletedLastMonth: 2000,
    },
    {
      id: "customer-c",
      name: "Customer C",
      feature: "inbox-triage-agent",
      revenueUsd: 1000,
      lastMonthByModel: { "claude-sonnet-5-5": 900, "gpt-4.1": 450 },
      perDayThisMonth: 62,
      tasksCompletedLastMonth: 900,
    },
  ],
  /** One day of Anthropic usage, recorded here and on the provider's bill. */
  reconciliation: {
    customerId: "customer-c",
    model: "claude-sonnet-5-5",
    day: 12,
    internalUsd: 100,
    providerUsd: 107,
  },
} as const;

export type AgencyCustomer = (typeof AGENCY.customers)[number];

export const aiCostUsd = (c: AgencyCustomer) =>
  Object.values(c.lastMonthByModel).reduce<number>((sum, n) => sum + n, 0);

export const contributionUsd = (c: AgencyCustomer) =>
  c.revenueUsd - aiCostUsd(c);

export const totals = {
  revenueUsd: AGENCY.customers.reduce((s, c) => s + c.revenueUsd, 0),
  aiCostUsd: AGENCY.customers.reduce((s, c) => s + aiCostUsd(c), 0),
};
