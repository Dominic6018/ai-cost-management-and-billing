import { after } from "next/server";
import { db } from "@/db";
import { authenticateApiKey } from "@/db/api-keys";
import { endReservation, reserveBudget } from "@/db/budget-reservations";
import { runCircuitAlerts } from "@/db/circuit-alerts";
import { hitRateLimit } from "@/db/rate-limits";
import {
  configuredChannels,
  parseAlertConfig,
} from "@/lib/budget-notifications";
import { RATE_LIMITS, rateLimitKey } from "@/lib/rate-limit";
import type { ReservationHandlerDeps } from "./reservations";
import { recordKeyRequest } from "@/app/api/key-rate-limit";

export const reservationDeps: ReservationHandlerDeps = {
  authenticate: (apiKey) => authenticateApiKey(db, apiKey),
  recordAuthFailure: (clientIp) =>
    hitRateLimit(
      db,
      RATE_LIMITS.apiKeyIp,
      rateLimitKey(RATE_LIMITS.apiKeyIp, clientIp),
    ),
  recordKeyRequest,
  reserve: (projectId, request, now) =>
    reserveBudget(db, projectId, request, now),
  release: (projectId, reservationId, now) =>
    endReservation(db, { projectId, reservationId, status: "released", now }),
  // After the response, so the reservation's lock is long gone. Each
  // opening is claimed before it's sent, so this and the scheduled job
  // never send one twice; one that fails is retried by the job.
  onBreakerOpened: () =>
    after(async () => {
      const config = parseAlertConfig(process.env);
      if (configuredChannels(config).length === 0) return;
      try {
        await runCircuitAlerts(db, { config });
      } catch (error) {
        console.error("Circuit breaker alert failed", error);
      }
    }),
};
