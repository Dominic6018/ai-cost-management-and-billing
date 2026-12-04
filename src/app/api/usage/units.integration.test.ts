import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authenticateApiKey, createApiKey } from "@/db/api-keys";
import { getSpendByAttribution } from "@/db/attribution-spend";
import { COMMAND_LINE } from "@/db/audit";
import {
  modelPricing,
  modelUnitPricing,
  projects,
  usageEvents,
} from "@/db/schema";
import { ALL_ORGANIZATIONS } from "@/db/scope";
import { repriceUnpriced } from "@/db/unpriced";
import { recordUsage } from "@/db/usage";
import { parseEnv } from "@/lib/env";
import { createUsageHandler } from "./handler";

// Runs against the database in DATABASE_URL after `npm run db:migrate`:
// the real POST /api/usage handler, key check and pricing, minus routing.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 1,
  onnotice: () => {},
});
const db = drizzle(client);

const slug = `it-units-${randomUUID()}`;
const model = `it-units/${randomUUID()}`;
let projectId: string;
let apiKey: string;

const handler = createUsageHandler({
  authenticate: (key) => authenticateApiKey(db, key),
  recordAuthFailure: async () => ({ limited: false, resetAt: new Date() }),
  recordUsage: (usage) => recordUsage(db, usage),
});

function post(payload: unknown) {
  return handler(
    new Request("http://localhost/api/usage", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    }),
  );
}

const base = { provider: "other", model, customerId: "acme" };

beforeAll(async () => {
  const [project] = await db
    .insert(projects)
    .values({ name: "Unit pricing test", slug })
    .returning();
  projectId = project.id;
  const key = await createApiKey(db, { projectSlug: slug, name: "units" });
  if (!key.ok) throw new Error("expected a key");
  apiKey = key.key;

  const source = {
    sourceUrl: "https://example.com/pricing",
    checkedOn: "2026-11-01",
  };
  await db.insert(modelPricing).values({
    provider: "other",
    model,
    inputPerMTokUsd: "5",
    outputPerMTokUsd: "40",
    effectiveFrom: new Date("2026-01-01T00:00:00Z"),
    ...source,
  });
  await db.insert(modelUnitPricing).values([
    // $0.04 an image until mid-November, then $0.03.
    {
      provider: "other",
      model,
      unit: "image",
      rateUsd: "0.04",
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
      effectiveTo: new Date("2026-11-16T00:00:00Z"),
      ...source,
    },
    {
      provider: "other",
      model,
      unit: "image",
      rateUsd: "0.03",
      effectiveFrom: new Date("2026-11-16T00:00:00Z"),
      ...source,
    },
    {
      provider: "other",
      model,
      unit: "image",
      imageTier: "1024x1024-hd",
      rateUsd: "0.08",
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
      ...source,
    },
    {
      provider: "other",
      model,
      unit: "megapixel",
      rateUsd: "0.0125",
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
      ...source,
    },
  ]);
});

afterAll(async () => {
  await db.delete(projects).where(eq(projects.id, projectId));
  await db.delete(modelPricing).where(eq(modelPricing.model, model));
  await db.delete(modelUnitPricing).where(eq(modelUnitPricing.model, model));
  await client.end();
});

describe("POST /api/usage with units", () => {
  it("prices images at the tier's rate and stores the units", async () => {
    const response = await post({
      ...base,
      units: { images: 2, imageTier: "1024x1024-hd" },
      requestId: "img-1",
      occurredAt: "2026-11-10T09:00:00Z",
      feature: "thumbnails",
    });
    expect(response.status).toBe(201);
    const { event } = await response.json();
    expect(event).toMatchObject({
      inputTokens: 0,
      outputTokens: 0,
      units: {
        images: 2,
        imageTier: "1024x1024-hd",
        megapixels: "0.000000",
        seconds: "0.000000",
        requests: 0,
      },
      unitCostUsd: "0.160000",
      costUsd: "0.160000",
      pricingStatus: "priced",
    });
  });

  it("adds tokens and units, at the rates of the day", async () => {
    const at = (occurredAt: string, requestId: string) =>
      post({
        ...base,
        inputTokens: 1000,
        outputTokens: 200,
        units: { images: 1, megapixels: 1.048576 },
        requestId,
        occurredAt,
      });
    // $0.013 of tokens + $0.04 image + 1.048576 MP × $0.0125 = $0.0131072
    const before = await (await at("2026-11-15T12:00:00Z", "mix-1")).json();
    expect(before.event).toMatchObject({
      costUsd: "0.066107",
      unitCostUsd: "0.053107",
    });
    // After the image rate drops on the 16th.
    const after = await (await at("2026-11-20T12:00:00Z", "mix-2")).json();
    expect(after.event).toMatchObject({
      costUsd: "0.056107",
      unitCostUsd: "0.043107",
    });
  });

  it("replays a retry and refuses the same id with other units", async () => {
    const same = await post({
      ...base,
      units: { images: 2, imageTier: "1024x1024-hd" },
      requestId: "img-1",
    });
    expect(same.status).toBe(200);
    const different = await post({
      ...base,
      units: { images: 3, imageTier: "1024x1024-hd" },
      requestId: "img-1",
    });
    expect(different.status).toBe(409);
  });

  it("refuses a cost sent by the caller", async () => {
    const response = await post({
      ...base,
      units: { images: 1, costUsd: 0.0001 },
    });
    expect(response.status).toBe(400);
  });

  it("stores usage with no unit rate as unpriced, then prices it", async () => {
    const response = await post({
      ...base,
      units: { seconds: 30 },
      requestId: "video-1",
      occurredAt: "2026-11-20T12:00:00Z",
    });
    expect(response.status).toBe(201);
    const { event } = await response.json();
    expect(event).toMatchObject({
      costUsd: null,
      unitCostUsd: "0.000000",
      pricingStatus: "unpriced",
      unpricedReason: "no_unit_pricing",
      units: { seconds: "30.000000" },
    });

    await db.insert(modelUnitPricing).values({
      provider: "other",
      model,
      unit: "second",
      rateUsd: "0.10",
      effectiveFrom: new Date("2026-11-01T00:00:00Z"),
      sourceUrl: "https://example.com/pricing",
      checkedOn: "2026-11-01",
    });
    await repriceUnpriced(db, COMMAND_LINE);
    const [stored] = await db
      .select()
      .from(usageEvents)
      .where(eq(usageEvents.id, event.id));
    expect(stored).toMatchObject({
      pricingStatus: "priced",
      costUsd: "3.000000",
      unitCostUsd: "3.000000",
    });
  });

  it("counts unit costs in the customer and feature breakdowns", async () => {
    const start = new Date("2026-11-01T00:00:00Z");
    const byCustomer = await getSpendByAttribution(db, ALL_ORGANIZATIONS, {
      key: "customerId",
      start,
      projectId,
      limit: 10,
    });
    // 0.16 + 0.066107 + 0.056107 + 3.00
    expect(byCustomer.top).toEqual([
      expect.objectContaining({ value: "acme", costUsd: "3.282214" }),
    ]);
    const byFeature = await getSpendByAttribution(db, ALL_ORGANIZATIONS, {
      key: "feature",
      start,
      projectId,
      limit: 10,
    });
    expect(byFeature.top).toContainEqual(
      expect.objectContaining({ value: "thumbnails", costUsd: "0.160000" }),
    );
  });
});
