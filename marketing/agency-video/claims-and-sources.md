# Claims and sources

Every claim the video makes, and what backs it. Three kinds:

- **Product, shown**: a screen captured from MeterVanta running locally
  against a demo database (never production), seeded by `seed/agency.ts`
  from `src/data/agency.ts`. Tagged on screen "MeterVanta product screen ·
  demo data".
- **Product, measured**: behaviour reproduced as animation, measured first
  against the same running app through its public API (`seed/verify-api.mjs`,
  14 Dec 2026). Tagged "Illustrative demo data", because the picture is
  drawn, though the outcome is the product's.
- **External**: one statistic, attributed on screen.

No customer, testimonial, logo, savings figure or financial result in the
video is real. The agency and its customers are fictional.

## The story's numbers (illustrative, consistent throughout)

| Claim                                      | Value                                                  | Where it comes from                                                                                  |
| ------------------------------------------ | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Three customers on a $1,000/month retainer | $3,000 revenue                                         | `agency.ts`; the seeded plan "Retainer", fee $1,000                                                  |
| November AI cost per customer              | A $150, B $400, C $1,350                               | Seeded usage, priced at the dated provider prices: $1.00 a request. Revenue page shows these exactly |
| Revenue minus AI API cost                  | +$850, +$600, −$350                                    | Revenue and AI API cost page: C "Costs more than billed", −$350.00, −35.0%                           |
| Provider bills                             | OpenAI $750, Anthropic $900, Google $250, total $1,900 | Sum of the seeded usage by provider                                                                  |

The video never calls these figures profit. The product's label is
"Revenue minus AI API cost" and the video says "revenue minus AI API cost"
and "before salaries or support".

## Product, shown

| Scene | Screen                                            | What it shows                                                                                               |
| ----- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 5     | Customers › Revenue                               | Customer C, Costs more than billed, −$350.00 for 2026-11                                                    |
| 5     | Usage › Breakdown by feature                      | inbox-triage-agent $1,482.0056, 73.9% of 30-day cost                                                        |
| 6     | Budgets › Edit project                            | Run budget 10.00; breaker: enforce, 300 s window, 12 reservations, 600 s cooldown                           |
| 6     | Budgets › Projects                                | Circuit breaker Open on run `customer-c-retry-…`, "Reservations in the window … 12 reservations (limit 12)" |
| 7     | Provider bills (reconciliation)                   | Anthropic, 2026-11-12, billed $107.000000, recorded $100.000000, difference −$7.000000, Different           |
| 7     | Customers › Month end                             | Charge the month; Apply prepaid credit; Create draft invoices in Stripe (test mode)                         |
| 8     | Customers                                         | Forecast: "Usage limit (retainer, $1,500.00) runs out around Dec 25 at the 7-day pace"                      |
| 8     | Usage › Breakdown by customer, per task_completed | A $0.0967, B $0.1885, C $1.6467 over the last 30 days                                                       |

## Product, measured (`seed/verify-api.mjs` results)

| Claim in the video                                                           | Measured result                                                                                                                                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "A usage report sent twice is counted once"                                  | The same usage `requestId` posted twice: first 201 `replayed: false`, second 200 `replayed: true`, same event id. One record                                        |
| Ten $2 requests at once against a $10 run budget: five allowed, five refused | 10 concurrent `POST /api/budget/reserve` of $2 on one run: 5 allowed, 5 denied with reason `run_budget`                                                             |
| A retry loop's 13th request refused by the circuit breaker                   | 16 sequential reservations on one run: the 13th was the first refused, reason `circuit_open`, circuit `{scope: "run", state: "open", tripped: ["window_requests"]}` |
| Customers A and B keep working                                               | Reservations for A and B at the same time: allowed, circuit closed                                                                                                  |
| Customer C's limit runs out around Dec 25                                    | Product forecast (shown on screen); the chart redraws it at C's $62/day pace from $806 on 13 Dec                                                                    |
| Cost per completed task $0.10 / $0.19 / $1.65                                | Product screen, last 30 days, rounded on the bars                                                                                                                   |
| Draft invoices in Stripe to review and send                                  | Month-end page text: "Nothing is sent; you review and send them from the Stripe dashboard"                                                                          |

## External statistic

Shown in scene 3: “Agents typically use about 4× more tokens than chat
interactions.”

- Anthropic, _How we built our multi-agent research system_, Anthropic
  Engineering, 13 June 2025.
  https://www.anthropic.com/engineering/multi-agent-research-system
- Exact text: "In our data, agents typically use about 4× more tokens than
  chat interactions, and multi-agent systems use about 15× more tokens than
  chats." It is Anthropic's own data, so it is attributed to Anthropic and
  not stated as an industry fact.

Researched and not used (kept for future cuts): FinOps Foundation, State of
FinOps 2026: 98% of 1,192 respondents manage AI spend, up from 31% two years
earlier. Respondents are FinOps practitioners, so it can't be stated as "98%
of companies".

## What the video does not claim, on purpose

- **No model routing.** MeterVanta does not route between models (that phase
  is not built). The video never suggests it.
- **No reversed charges.** Refusing a request stops new spend; it does not
  undo spend already incurred. The video says an alert "cannot recover money
  already spent", and the product stops what comes next.
- **The breaker covers reserved calls only.** It refuses reservations; calls
  that don't reserve first aren't stopped (the product's settings page says
  so). The video only shows requests going through the budget check.
- **Billed isn't collected.** The invoices are drafts in Stripe; the video
  says so, and that paid and outstanding are tracked apart.
- **No savings figures** and no customer results.
