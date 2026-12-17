import { describe, expect, it, vi } from "vitest";
import type { RateLimitResult } from "@/db/rate-limits";
import { authorizeApiKey, type ApiKeyDeps } from "./authorize";

const now = new Date("2026-12-18T12:00:00Z");
const request = () =>
  new Request("https://costs.example.com/api/usage", {
    method: "POST",
    headers: { authorization: "Bearer act_valid" },
  });

function deps(limit: RateLimitResult | null) {
  const recordKeyRequest = vi.fn(async () => limit);
  const value: ApiKeyDeps = {
    authenticate: async () => ({
      ok: true,
      projectId: "project-1",
      apiKeyId: "key-1",
      scope: "ingest",
    }),
    recordAuthFailure: vi.fn(),
    recordKeyRequest,
    now: () => now,
  };
  return { value, recordKeyRequest };
}

describe("authorizeApiKey's limit for valid keys", () => {
  it("counts each request against its key, and lets it through under the limit", async () => {
    const { value, recordKeyRequest } = deps({
      limited: false,
      resetAt: new Date(now.getTime() + 30_000),
    });
    expect(await authorizeApiKey(request(), value)).toEqual({
      ok: true,
      projectId: "project-1",
    });
    expect(recordKeyRequest).toHaveBeenCalledWith("key-1");
  });

  it("returns 429 with Retry-After once the key is over its limit", async () => {
    const { value } = deps({
      limited: true,
      resetAt: new Date(now.getTime() + 41_200),
    });
    const result = await authorizeApiKey(request(), value);
    if (result.ok) throw new Error("expected a refusal");
    expect(result.response.status).toBe(429);
    expect(result.response.headers.get("retry-after")).toBe("42");
    expect(await result.response.json()).toEqual({
      error: {
        code: "rate_limited",
        message: "Too many requests with this API key. Retry in 42 seconds.",
      },
    });
  });

  it("lets everything through when the limit is off", async () => {
    const { value } = deps(null);
    expect((await authorizeApiKey(request(), value)).ok).toBe(true);
  });

  it("doesn't count a key used in the wrong place", async () => {
    const { value, recordKeyRequest } = deps({
      limited: true,
      resetAt: now,
    });
    const result = await authorizeApiKey(request(), value, "read");
    if (result.ok) throw new Error("expected a refusal");
    expect(result.response.status).toBe(403);
    expect(recordKeyRequest).not.toHaveBeenCalled();
  });
});
