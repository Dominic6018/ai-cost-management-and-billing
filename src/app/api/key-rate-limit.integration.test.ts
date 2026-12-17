import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApiKey } from "@/db/api-keys";
import { projects } from "@/db/schema";
import { parseEnv } from "@/lib/env";
import { POST } from "./usage/route";

// The route's database module refuses to load outside Next.js.
vi.mock("server-only", () => ({}));

// Runs against the database in DATABASE_URL after `npm run db:migrate`.
const client = postgres(parseEnv().DATABASE_URL, {
  max: 1,
  onnotice: () => {},
});
const db = drizzle(client);
const slug = `it-${randomUUID()}`;
let projectId: string;
let key: string;

beforeAll(async () => {
  const [project] = await db
    .insert(projects)
    .values({ name: "Key limit test", slug })
    .returning({ id: projects.id });
  projectId = project.id;
  const created = await createApiKey(db, { projectSlug: slug, name: "limit" });
  if (!created.ok) throw new Error("setup failed");
  key = created.key;
});

afterEach(() => vi.unstubAllEnvs());

afterAll(async () => {
  // Deleting the project cascades to its API keys.
  await db.delete(projects).where(eq(projects.id, projectId));
  await client.end();
});

// An invalid body: the key is checked and counted, but nothing is stored.
const send = () =>
  POST(
    new Request("https://costs.example.com/api/usage", {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: "{}",
    }),
  );

describe("the limit on a valid API key", () => {
  it("refuses requests over API_KEY_RATE_LIMIT a minute with a 429 and Retry-After", async () => {
    vi.stubEnv("API_KEY_RATE_LIMIT", "2");
    expect((await send()).status).toBe(400);
    expect((await send()).status).toBe(400);
    const refused = await send();
    expect(refused.status).toBe(429);
    const retryAfter = Number(refused.headers.get("retry-after"));
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect((await refused.json()).error.code).toBe("rate_limited");

    // 0 turns it off.
    vi.stubEnv("API_KEY_RATE_LIMIT", "0");
    expect((await send()).status).toBe(400);
  });
});
