// An image generation feature: one request rewrites the prompt (tokens), the
// next generates images (billed per image, at a size and quality tier), and
// a third does both on one request. Provider calls are stand-ins
// (fake-models.mjs), so it needs no provider keys.
//
// Usage (Node 22.18+, from the repository root):
//   COST_TRACKER_API_KEY=act_...        an ingest key for the project
//   node examples/image-generation/app.mjs [base URL]
//
// Image usage needs unit prices for example-studio/image-1; see README.md.

import {
  createCostTracker,
  usageFromResponse,
} from "../../clients/typescript/cost-tracker.ts";
import { generateImages, rewritePrompt } from "./fake-models.mjs";

const baseUrl = process.argv[2] ?? "http://localhost:3000";
const apiKey = process.env.COST_TRACKER_API_KEY;
if (!apiKey) {
  console.error(
    "Set COST_TRACKER_API_KEY to a key from `npm run api-key -- create`.",
  );
  process.exit(1);
}

// Request IDs must be unique per project, so each run gets its own.
const sample = `images-${Date.now()}`;
const tracker = createCostTracker({ baseUrl, apiKey });
const run = tracker.with({
  customerId: "cus_acme",
  feature: "product-images",
  runId: sample,
  tags: { sample },
});

/** The tier a unit price is for: size, plus "-hd" for high quality. */
const tierOf = ({ size, quality }) => (quality === "hd" ? `${size}-hd` : size);

const show = (step, model, result) =>
  console.log(
    `${step.padEnd(22)} ${model.padEnd(24)} ${
      result.costUsd === null
        ? "unpriced: add its unit price"
        : `$${result.costUsd}`
    }`,
  );

console.log(`Run ${sample}\n`);

// 1. Tokens only: an ordinary tracked chat completion.
const rewrite = await rewritePrompt("a red bicycle", `chatcmpl-${sample}`);
show("rewrite prompt", "gpt-4.1", await run.record(usageFromResponse(rewrite)));

// 2. Units only: two standard images. The image API reports no tokens, so
// send 0 and the units; MeterVanta prices them at the dated unit rate.
const standard = {
  prompt: rewrite.choices[0].message.content,
  n: 2,
  size: "1024x1024",
  quality: "standard",
};
const images = await generateImages(standard, `img-${sample}-1`);
show(
  "2 images 1024x1024",
  images.model,
  await run.record({
    provider: "other",
    model: images.model,
    inputTokens: 0,
    outputTokens: 0,
    units: { images: images.data.length, imageTier: tierOf(standard) },
    requestId: images.id,
  }),
);

// 3. Tokens and units on one request: a model that reads the prompt in
// tokens and bills each HD image on top.
const hd = { ...standard, n: 1, quality: "hd" };
const hdImage = await generateImages(hd, `img-${sample}-2`);
show(
  "1 HD image + prompt",
  hdImage.model,
  await run.record({
    provider: "other",
    model: hdImage.model,
    inputTokens: 1000,
    outputTokens: 0,
    units: { images: hdImage.data.length, imageTier: tierOf(hd) },
    requestId: hdImage.id,
  }),
);
