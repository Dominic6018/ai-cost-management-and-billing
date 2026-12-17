import { db } from "@/db";
import { hitRateLimit, type RateLimitResult } from "@/db/rate-limits";
import { apiKeyRequestRule, rateLimitKey } from "@/lib/rate-limit";

/**
 * Counts a request made with a valid API key against API_KEY_RATE_LIMIT;
 * null when that's 0, which turns the limit off.
 */
export async function recordKeyRequest(
  apiKeyId: string,
): Promise<RateLimitResult | null> {
  const rule = apiKeyRequestRule(process.env);
  return rule ? hitRateLimit(db, rule, rateLimitKey(rule, apiKeyId)) : null;
}
