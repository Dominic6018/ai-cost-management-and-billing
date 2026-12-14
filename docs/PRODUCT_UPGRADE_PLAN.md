# Product upgrade plan

Phases A to E are Milestones 11 to 15 in the [roadmap](ROADMAP.md). How the product gets from what [the audit](PRODUCT_UPGRADE_AUDIT.md) found to a trustworthy AI cost and profitability platform. Work is ordered so that nothing depends on numbers that can't yet be trusted: the cost ledger and tenant boundaries first, customer billing only after them. Status is tracked in [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md).

Each slice ships as one pull request: schema and migration, logic, API, authorization, UI where it applies, tests, then docs.

## Phase A: financial reliability (done)

| Slice | What                                                                                                                                                                                                                                                                            | Depends on | Status      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------- |
| A1    | Exact integer cost arithmetic                                                                                                                                                                                                                                                   | —          | Done (#132) |
| A3a   | Request ids unique per project                                                                                                                                                                                                                                                  | —          | Done (#132) |
| A2    | Keep unpriced usage: nullable cost and a `pricing_status` (`priced`, `unpriced`), shown as a count on the overview and excluded from totals with a visible caveat; an idempotent, audited `npm run reprice` once a price is added; OpenTelemetry spans kept instead of rejected | A1         | Done (#133) |
| A3b   | Ingestion health: counts of accepted, replayed, conflicting, rejected and unpriced events per project and day                                                                                                                                                                   | A2         | Done (#143) |
| A4    | Budget reservations: `POST /api/budget/reserve` (atomic, row-locked per project), settle on recorded usage by reservation id, expire unsettled ones; the existing check stays advisory and is labelled so in the UI                                                             | A2         | Done (#135) |
| A5    | Per-organization project slugs; organization-scoped audit for command-line changes                                                                                                                                                                                              | —          | Done (#141) |

Gate: Phase A is done when unpriced usage survives and can be priced exactly once, replays never double count, reservations hold under concurrent tests, and every query is organization-scoped (already true).

## Phase B: integration experience

| Slice | What                                                                                                                                                        | Depends on |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| B1    | Client delivery: bounded in-memory queue with backoff and jitter, `flush()` on exit hooks where the runtime allows, counters for dropped usage              | —          |
| B2    | Streaming: wrap OpenAI, Anthropic and Gemini streams to read the final usage without changing what the app receives; mark interrupted streams as incomplete | A2         |
| B3    | Source de-duplication: one request seen by a client and by OpenTelemetry (or LiteLLM) counted once, by a shared source identity and documented precedence   | A3b        |
| B4    | Quickstarts that run end to end, troubleshooting, a deterministic sample app                                                                                | B1, B2     |

## Phase C: billing, credits and profitability

Starts only after Phase A (Gate 1).

| Slice | What                                                                                                                      | Depends on                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| C1    | Billing ledger separate from provider cost: customers, plans, allowances, metered usage, adjustments; append-only entries | A2, A4                                          |
| C2    | Credits and entitlements: grant, consume, expire, refund, idempotent                                                      | C1                                              |
| C3    | Optional Stripe (test mode only by default): signed, idempotent webhooks; disabled cleanly when unconfigured              | C1. Needs a Stripe test account from the owner. |
| C4    | Revenue records and a profitability view labelled "revenue minus AI API cost", never "profit"                             | C1                                              |

## Phase D: insights

| Slice | What                                                                                                                                | Depends on |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| D1    | Spend variance: why a period cost more, split into volume, model mix, token mix, cache rate and price changes                       | A2         |
| D2    | Forecasts with method, horizon and a data-sufficiency check; "insufficient data" for sparse history                                 | D1         |
| D3    | Savings scenarios (caching, batching, model choice) from measured workload and prices, labelled as estimates with no quality claims | D1         |

## Phase E: product finish

| Slice | What                                                                                                                                                         | Depends on       |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| E1    | Navigation across Overview, Usage, Prices, Budgets, Customers, Insights, Integrations, Team                                                                  | —                |
| E2    | Onboarding in the UI: create projects and API keys, invite accounts, assign roles; the CLI stays                                                             | A5               |
| E3    | Customer portal: read-only, one customer's usage and billable activity                                                                                       | C1, tenant tests |
| E4    | Three demo scenarios (support SaaS, multi-model agents, usage billing), labelled sample data                                                                 | C2 for the third |
| E5    | Remaining documents: architecture, cost accounting and billing, integrations, demos, competitive matrix, release readiness; screenshots from the running app | each phase       |

## Phase F: cost control

From [the cost control audit](PRODUCT_UPGRADE_AUDIT.md#cost-control-audit-15-december-2026). P0 slices first; nothing in a later row starts while a P0 defect is open. Each slice is one pull request with its migration, tests against real PostgreSQL in CI, and docs.

| Slice | Priority | What                                                                                                                                                                                                                                                                                                                                                                                                            | Acceptance                                                                                                                                                                             |
| ----- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1    | P0       | Reservation lifecycle: a hold settled by unpriced usage keeps counting until the usage is priced; usage after a hold lapsed still settles it; each settlement records its actual cost, so overruns and lapsed holds are listed on `/ingestion`                                                                                                                                                                  | 100 concurrent $2 holds on $10 grant 5; unpriced settlement keeps the budget held; settling twice changes nothing; a late settlement and an overrun are both visible                   |
| F2    | P0       | Run limits: optional caps on a run's steps (reservations) and duration, beside its money cap; the first refusal stops the run in the database with its reason, refused from then on until an admin resumes it                                                                                                                                                                                                   | An agent retrying a failing tool is stopped at its step cap; its usage stays; other runs carry on; the stop survives a restart; the reason is on the project page and in the audit log |
| F3    | P1       | Spend circuit breaker per run, customer or project: trips when spend or requests in a rolling window pass a project's limits, or one step's estimate passes a per-step limit. State `closed → open → half_open → closed` in the database, decided under the project's lock; monitor or enforce mode; one probe at a time after the cooldown; admins reset it; opening is audited and notified by the alerts job | A runaway run is stopped before its budget is gone; another customer isn't; parallel instances agree; a restart keeps it open; a probe can't spend past the limit                      |
| F4    | P0       | Stored reconciliation: each run saved with provider, period, scope, status and per-day lines; days the provider hasn't finished reporting marked pending, not different; repeat runs replace, never add; a dashboard page for default-organization admins                                                                                                                                                       | $100 recorded against $107 billed shows $7; running twice stores one result; usage is never changed                                                                                    |
| F5    | P1       | Late usage: a charged month whose usage grew is shown, and a true-up posts the difference once as its own entry                                                                                                                                                                                                                                                                                                 | A month charged twice posts once; late usage is billed once; customers see "Usage adjustment", never cost                                                                              |
| F6    | P1       | Collected revenue: `/revenue` shows billed and paid apart and flags customers whose AI API cost passes their revenue                                                                                                                                                                                                                                                                                            | $99 billed and $150 of cost shows −$51 and a flag; an unpaid invoice isn't collected                                                                                                   |
| F7    | P2       | Forecast by customer, and the day a budget runs out at the current pace                                                                                                                                                                                                                                                                                                                                         | Sparse data says so; the date names its budget                                                                                                                                         |
| F8    | P2       | Model routing, only after a decision: an advisory policy endpoint (allowed models, required capabilities, budget left) that returns a choice and its reasons, opt-in. A routing proxy is out of scope unless the owner asks for one, since it would see prompts                                                                                                                                                 | Mandatory requirements exclude models; a cheaper model isn't chosen against policy; each fallback reserves on its own                                                                  |

## Decisions needed from the owner

- **Stripe test account** (C3), and whether customer billing is in scope at all; the roadmap lists it as optional.
- **An identity provider** for single sign-on.
- **Deployment approval** for any live environment.

## Decisions made here

- **Request ids are scoped to a project**, like `outcomeId`. Two projects can no longer block or detect each other's events. One request reported by two projects is now stored twice, which is a configuration mistake visible in each project's own data.
- **Costs round once, half up, to a micro-dollar per request.** Totals are sums of stored per-request costs, so dashboards, exports and reconciliation agree.
