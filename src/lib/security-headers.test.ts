import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

async function headersFor(path: string) {
  const rules = (await nextConfig.headers?.()) ?? [];
  const found = new Map<string, string>();
  for (const rule of rules) {
    // The sources used here are a path, or a path prefix ending in :path*.
    const prefix = rule.source.replace(/\/:path\*$/, "");
    const matches =
      rule.source === "/:path*" ||
      path === rule.source ||
      (rule.source.endsWith(":path*") && path.startsWith(`${prefix}/`));
    // Later rules win, as in Next.js.
    if (matches) for (const h of rule.headers) found.set(h.key, h.value);
  }
  return found;
}

describe("security headers", () => {
  it("are sent on every page", async () => {
    const headers = await headersFor("/overview");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(headers.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });

  it("include a Content-Security-Policy that only reports", async () => {
    const headers = await headersFor("/overview");
    expect(headers.has("Content-Security-Policy")).toBe(false);
    const csp = headers.get("Content-Security-Policy-Report-Only") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("form-action 'self'");
  });

  it.each(["/invite/abc", "/reset-password/abc", "/portal/abc"])(
    "send no Referer from %s, whose URL holds a secret",
    async (path) => {
      expect((await headersFor(path)).get("Referrer-Policy")).toBe(
        "no-referrer",
      );
    },
  );
});
