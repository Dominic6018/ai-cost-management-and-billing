# Sample app: image generation

Image APIs bill per image, often at a price that depends on size and quality, not in tokens. This sample shows how to record that usage. It needs a running tracker and no provider keys: the provider calls in [fake-models.mjs](fake-models.mjs) return fixed responses, so every run stores the same costs.

[app.mjs](app.mjs) records three requests for one customer and feature:

1. A prompt rewrite with gpt-4.1, recorded from the response like any chat completion: **tokens only**.
2. Two standard 1024×1024 images from `example-studio/image-1`, a made-up image model: **units only**. The request sends `inputTokens: 0`, `outputTokens: 0` and `units: { images: 2, imageTier: "1024x1024" }`.
3. One HD image with 1,000 prompt tokens: **tokens and units on one request**.

The client never sends a cost. MeterVanta prices the units with the unit rate in effect when the request occurred, the same way it prices tokens.

## Add the unit prices

`example-studio/image-1` is made up, so it has no seed prices. Add them on **Prices → Add unit price** (`/prices/units/new`), as an admin:

| Provider | Model                    | Unit      | Image tier     | Rate (USD) |
| -------- | ------------------------ | --------- | -------------- | ---------- |
| other    | `example-studio/image-1` | per image | `1024x1024`    | 0.04       |
| other    | `example-studio/image-1` | per image | `1024x1024-hd` | 0.08       |

Request 3 also uses tokens, so the model needs a token price too: on **Add price**, input $5 and output $0 per million tokens. A request with only units needs no token price.

These rates are examples. For a real model, copy each rate from the provider's pricing page and enter that page as the source. Without the unit prices, the image requests are still stored, as unpriced with the reason `no_unit_pricing`, and you can price them later from the overview.

## Run

Node 22.18+, from the repository root, with an ingest key from the [quickstart](../../docs/QUICKSTART.md#2-create-api-keys):

```bash
COST_TRACKER_API_KEY=act_... node examples/image-generation/app.mjs [base URL]
```

```text
Run images-1794584675584

rewrite prompt         gpt-4.1                  $0.001280
2 images 1024x1024     example-studio/image-1   $0.080000
1 HD image + prompt    example-studio/image-1   $0.085000
```

| Request             | Usage                              | Cost      |
| ------------------- | ---------------------------------- | --------- |
| Rewrite, gpt-4.1    | 400 input × $2/M, 60 output × $8/M | $0.001280 |
| 2 standard images   | 2 × $0.04                          | $0.080000 |
| 1 HD image + prompt | 1,000 input × $5/M + 1 × $0.08     | $0.085000 |

All three show up in the customer, feature and agent breakdowns, since those add up each request's whole cost.

## Make it real

Replace the stand-in with your image API call and record its units. Choose tier names that match the provider's price list, and use the same names on the unit prices:

```js
const result = await images.generate({
  model,
  prompt,
  n: 2,
  size: "1024x1024",
  quality: "hd",
});
await tracker.record({
  provider: "other",
  model,
  inputTokens: 0,
  outputTokens: 0,
  units: { images: result.data.length, imageTier: "1024x1024-hd" },
  requestId: result.id,
});
```

Other units are `megapixels` (decimal), `seconds` (decimal, e.g. for video) and `requests`. If a provider reports image tokens instead, as OpenAI's gpt-image models do, use `usageFromResponse()` and token prices.
