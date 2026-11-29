import { createHash, timingSafeEqual } from "node:crypto";

export interface CronDeps {
  /** CRON_SECRET: the jobs are off without one. */
  secret: () => string | undefined;
  /** The job; its result is the response's body. */
  run: () => Promise<Record<string, unknown>>;
}

const json = (status: number, body: unknown) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });

/** Compares secrets in constant time, whatever their lengths. */
function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * A scheduled job's endpoint. Vercel Cron calls it with
 * `Authorization: Bearer <CRON_SECRET>`; anything else is refused, and
 * without CRON_SECRET the endpoint is off, so jobs never run by accident.
 */
export function createCronHandler(deps: CronDeps) {
  return async function handleCron(request: Request) {
    const secret = deps.secret()?.trim();
    if (!secret) {
      return json(404, {
        error: {
          code: "not_configured",
          message: "Scheduled jobs are off: set CRON_SECRET to turn them on",
        },
      });
    }
    const header = request.headers.get("authorization") ?? "";
    const given = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!given || !sameSecret(given, secret)) {
      return json(401, {
        error: { code: "unauthorized", message: "Invalid or missing token" },
      });
    }
    return json(200, await deps.run());
  };
}
