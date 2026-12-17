import { createHash } from "node:crypto";

export interface RateLimitRule {
  /** Prefix that keeps each rule's counters apart. */
  scope: string;
  /** Attempts allowed per window; the next one is refused. */
  limit: number;
  windowMs: number;
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const RATE_LIMITS = {
  /** Sign-in attempts per email address; a successful sign-in resets it. */
  signInEmail: { scope: "sign-in:email", limit: 5, windowMs: FIFTEEN_MINUTES },
  /** Failed sign-ins per client IP, across all email addresses. */
  signInIp: { scope: "sign-in:ip", limit: 20, windowMs: FIFTEEN_MINUTES },
  /** Password reset emails asked for, per email address. */
  passwordResetEmail: {
    scope: "password-reset:email",
    limit: 3,
    windowMs: 60 * 60 * 1000,
  },
  /** Password reset emails asked for, per client IP. */
  passwordResetIp: {
    scope: "password-reset:ip",
    limit: 10,
    windowMs: 60 * 60 * 1000,
  },
  /** Sign-up codes sent, first or again, per email address. */
  signUpEmail: { scope: "sign-up:email", limit: 5, windowMs: 60 * 60 * 1000 },
  /** Sign-up codes sent, first or again, per client IP. */
  signUpIp: { scope: "sign-up:ip", limit: 10, windowMs: 60 * 60 * 1000 },
  /** Sign-up codes tried per client IP, across all addresses. */
  signUpVerifyIp: {
    scope: "sign-up-verify:ip",
    limit: 30,
    windowMs: FIFTEEN_MINUTES,
  },
  /** Rejected API keys per client IP. */
  apiKeyIp: { scope: "api-key:ip", limit: 30, windowMs: FIFTEEN_MINUTES },
} as const satisfies Record<string, RateLimitRule>;

/** Requests a minute each API key may make unless API_KEY_RATE_LIMIT says otherwise. */
export const DEFAULT_API_KEY_RATE_LIMIT = 1200;

/**
 * The limit on a valid API key's requests: API_KEY_RATE_LIMIT requests a
 * minute (DEFAULT_API_KEY_RATE_LIMIT when unset), or null when it's 0,
 * which turns the limit off. Throws for any other value.
 */
export function apiKeyRequestRule(
  env: Record<string, string | undefined>,
): RateLimitRule | null {
  const raw = env.API_KEY_RATE_LIMIT?.trim();
  const limit = raw ? Number(raw) : DEFAULT_API_KEY_RATE_LIMIT;
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new Error(
      "API_KEY_RATE_LIMIT must be a whole number of requests a minute per API key, or 0 for no limit",
    );
  }
  if (limit === 0) return null;
  return { scope: "api-key:requests", limit, windowMs: 60 * 1000 };
}

/** The stored key for `value` under a rule. Hashed, so emails and IPs aren't stored. */
export function rateLimitKey(rule: RateLimitRule, value: string): string {
  const digest = createHash("sha256").update(value).digest("hex");
  return `${rule.scope}:${digest}`;
}

/**
 * The client IP as seen by the nearest proxy: the last X-Forwarded-For
 * entry, which a proxy such as Caddy or nginx sets or appends itself.
 * Next.js fills the header from the socket when no proxy set it.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const last = forwarded
    ?.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .at(-1);
  return last || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Whole seconds until `resetAt`, at least 1, for a Retry-After header. */
export function retryAfterSeconds(resetAt: Date, now: Date): number {
  return Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));
}
