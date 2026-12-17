import type { NextConfig } from "next";

/**
 * A Content-Security-Policy that only reports, for now: browsers log what
 * it would block to the console, so it can be tightened and enforced once
 * nothing legitimate shows up. Next.js inlines scripts and styles, and its
 * development server evaluates code.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // The Docker build sets NEXT_OUTPUT=standalone to produce a self-contained
  // server; `npm start` needs the default output, so it stays opt-in.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Next 16's `next dev` otherwise writes an AGENTS.md of instructions for
  // AI coding tools into the repository root on every start.
  agentRules: false,
  async headers() {
    // Pages whose URL is a secret (an invitation, a password reset, a
    // customer's portal) never send it on as a Referer, not even to this
    // site's own assets. Their pages also say so in a meta tag.
    const secretPages = ["/invite", "/reset-password", "/portal"];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // No page is meant to be framed, so it can't be clickjacked.
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy-Report-Only",
            value: contentSecurityPolicy,
          },
        ],
      },
      ...secretPages.map((page) => ({
        source: `${page}/:path*`,
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      })),
    ];
  },
};

export default nextConfig;
