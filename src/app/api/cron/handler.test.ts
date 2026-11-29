import { describe, expect, it, vi } from "vitest";
import { createCronHandler } from "./handler";

const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/job", {
    headers: authorization ? { authorization } : {},
  });

describe("scheduled job endpoints", () => {
  it("are off without CRON_SECRET, and run nothing", async () => {
    const run = vi.fn();
    const handle = createCronHandler({ secret: () => undefined, run });
    const response = await handle(request("Bearer anything"));
    expect(response.status).toBe(404);
    expect((await response.json()).error.code).toBe("not_configured");
    expect(run).not.toHaveBeenCalled();
  });

  it("refuse a missing or wrong token", async () => {
    const run = vi.fn();
    const handle = createCronHandler({ secret: () => "s3cret-value", run });
    for (const header of [
      undefined,
      "Bearer wrong",
      "s3cret-value",
      "Basic s3cret-value",
    ]) {
      expect((await handle(request(header))).status).toBe(401);
    }
    expect(run).not.toHaveBeenCalled();
  });

  it("run the job for Vercel's token and return its summary", async () => {
    const handle = createCronHandler({
      secret: () => " s3cret-value ",
      run: async () => ({ charged: 2 }),
    });
    const response = await handle(request("Bearer s3cret-value"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ charged: 2 });
  });
});
