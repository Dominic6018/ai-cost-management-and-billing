# Voiceover script

MeterVanta, three-minute agency product video. This is the narration the
captions are cut from (`src/data/script.json` is the source; the captions,
`.srt` and `.vtt` are generated from it by `npm run captions`).

**Status: not recorded.** The rendered video carries the script as on-screen
headlines and captions over music. No natural-sounding voice was available
here: the machine has only the robotic Windows SAPI voices, and a synthetic
voice service would need an account key. To add a voice, record these lines
against the timings below, place the file at `public/audio/voice.wav`, add an
`<Audio>` for it in `src/Video.tsx` (and duck the score by about 8 dB under
it), then render again.

- **Pronunciation:** MeterVanta is _MEE-ter-VAN-tah_.
- **Delivery:** calm, confident, conversational; a founder talking to a
  founder, not an announcer. About 130 to 140 words a minute; let the
  numbers land.
- **Numbers:** "minus three hundred and fifty dollars"; "ten cents";
  "a dollar sixty-five".

## 0:00–0:15 · More customers. Less profit?

On screen: _Your most active AI customer might be your least profitable one._

> Your AI agency is growing.
>
> More clients, more automation, more revenue.
>
> But what if your busiest customer is actually costing you more than they pay?

## 0:15–0:35 · The hidden cost of serving your customers

On screen: _Revenue is visible. Hidden losses are not._

> Three clients, a thousand dollars a month each.
>
> But one of them uses thirteen hundred and fifty dollars of AI.
>
> That's a loss of three hundred and fifty dollars, before salaries or support.
>
> Your provider invoices tell you what you spent.
>
> Not which customer spent it.

## 0:35–0:55 · Paying for AI that delivers nothing

On screen: _An alert cannot recover money already spent._

> Then an agent gets stuck retrying a failed task.
>
> Calls multiply, costs climb, and the customer still gets no result.
>
> Agents can use several times the tokens of a chat.
>
> By the time a spending alert arrives, the money is already spent.

## 0:55–1:05 · Introducing MeterVanta

On screen: _Meet MeterVanta._

> MeterVanta brings AI costs, spending controls and customer billing together,
>
> so you can see the money, and steer it.

## 1:05–1:32 · Discover which customers actually make you money

On screen: _Know which customers are profitable._

> MeterVanta prices every request and ties it to the customer, agent and feature behind it.
>
> Now you can see which accounts earn money, which ones lose it, and where the cost comes from.
>
> Customer C's inbox triage agent cost more than the account paid last month.
>
> That's what you need to fix the price, or the workflow.

## 1:32–2:00 · Protect your money before it is spent

On screen: _Prevent overspending. Don't just report it._

> MeterVanta can hold budget before a supported step runs.
>
> Ten requests arrive at once with ten dollars left.
>
> Five are allowed, five are refused: never more than the budget.
>
> And when an agent starts looping, the circuit breaker refuses its new requests,
>
> while your other customers keep working.

## 2:00–2:25 · Turn AI usage into accurate customer revenue

On screen: _Stop losing money between usage and billing._

> Usage from OpenAI, Anthropic and Google lands in one record.
>
> A usage report sent twice is counted once, not twice.
>
> Compare it with the provider's bill, and a seven-dollar gap stands out to investigate.
>
> At month end, each customer is charged from the same records,
>
> with draft invoices in Stripe for you to review and send.

## 2:25–2:48 · Grow without losing financial control

On screen: _Make every AI dollar accountable._

> See which customer will run through its limit before the month is out.
>
> And measure what each completed task really costs:
>
> ten cents for one customer, a dollar sixty-five for another.
>
> Spending more on AI doesn't mean delivering more.

## 2:48–3:00 · A better foundation for your AI business

On screen: _Grow your AI business. Not your unexpected costs._

> Know what AI costs your business. Control what you spend.
>
> Bill what you're owed. Protect your margins, with MeterVanta.

---

351 words over 3:00.
