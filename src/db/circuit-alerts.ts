import { and, eq, gte, isNull, ne, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  emailMessage,
  postToChannel,
  slackEscape,
  type AlertConfig,
  type DeliveryOptions,
} from "@/lib/budget-notifications";
import type { AlertChannel } from "./schema";
import { circuitBreakers, projects, type CircuitBreaker } from "./schema";
import { alertRouting } from "./alert-routing";

type Database = Pick<PgDatabase<PgQueryResultHKT>, "select" | "update">;

/** The webhook event for a breaker that opened. */
export const CIRCUIT_EVENT = "circuit.opened";

/**
 * How far back a breaker that has closed again is still worth telling
 * about: one that opened and closed between runs of the job was never
 * announced, but a missed alert from weeks ago is only noise.
 */
export const CLOSED_ALERT_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

export interface CircuitAlert {
  breaker: CircuitBreaker;
  project: { id: string; name: string; slug: string };
}

export interface CircuitAlertResult {
  alert: CircuitAlert;
  channel: AlertChannel;
  outcome: "sent" | "failed" | "would_send";
  error?: string;
}

const REASONS: Record<string, string> = {
  window_spend: "spend in its window",
  window_requests: "reservations in its window",
  step_cost: "one step's cost",
};

function scopeText({ breaker }: CircuitAlert): string {
  if (breaker.scope === "project") return "the whole project";
  return `${breaker.scope} ${breaker.scopeKey}`;
}

function sentence(alert: CircuitAlert, name: string): string {
  const why = alert.breaker.reasons.map((r) => REASONS[r] ?? r).join(", ");
  const what =
    alert.breaker.state === "closed"
      ? "It has closed again since."
      : alert.breaker.mode === "enforce"
        ? `Its reservations are refused until ${alert.breaker.retryAt?.toISOString() ?? "it's reset"}.`
        : "It's in monitor mode, so nothing was refused.";
  return `The circuit breaker for ${scopeText(alert)} in ${name} opened: ${why} passed its limit. ${what}`;
}

/** Each channel's body for one opened breaker. */
export function circuitMessage(alert: CircuitAlert, now: Date) {
  const { breaker, project } = alert;
  return {
    event: CIRCUIT_EVENT,
    webhookBody: {
      type: CIRCUIT_EVENT,
      project,
      scope: breaker.scope,
      scopeKey: breaker.scopeKey,
      mode: breaker.mode,
      state: breaker.state,
      reasons: breaker.reasons,
      evidence: breaker.evidence,
      openedAt: breaker.openedAt.toISOString(),
      retryAt: breaker.retryAt?.toISOString() ?? null,
      sentAt: now.toISOString(),
    },
    slackBody: {
      text: `:octagonal_sign: ${sentence(alert, `*${slackEscape(project.name)}*`)}`,
    },
    email: emailMessage(
      `${project.name}: circuit breaker opened for ${scopeText(alert)}`,
      sentence(alert, project.name),
    ),
  };
}

/**
 * Tells admins about breakers that opened since they were last told: each
 * opening once, to each of its project's organization's channels (see
 * alertRouting), including one that has closed again since (opened in the
 * last week). The opening is claimed before sending, and released if every
 * channel failed, so the next run retries it.
 */
export async function runCircuitAlerts(
  db: Database,
  options: DeliveryOptions & { config: AlertConfig; dryRun?: boolean },
): Promise<CircuitAlertResult[]> {
  const now = options.now ?? new Date();
  const routing = await alertRouting(db, options.config);
  if (!routing.any) return [];

  const rows = await db
    .select({
      breaker: circuitBreakers,
      project: { id: projects.id, name: projects.name, slug: projects.slug },
      organizationId: projects.organizationId,
    })
    .from(circuitBreakers)
    .innerJoin(projects, eq(projects.id, circuitBreakers.projectId))
    .where(
      and(
        isNull(circuitBreakers.notifiedAt),
        or(
          ne(circuitBreakers.state, "closed"),
          gte(
            circuitBreakers.openedAt,
            new Date(now.getTime() - CLOSED_ALERT_LOOKBACK_MS),
          ),
        ),
      ),
    );

  const results: CircuitAlertResult[] = [];
  for (const { organizationId, ...alert } of rows) {
    const channels = routing.channels(organizationId);
    const config = routing.config(organizationId);
    // Nowhere to send it: leave it unclaimed.
    if (channels.length === 0) continue;
    if (options.dryRun) {
      for (const channel of channels) {
        results.push({ alert, channel, outcome: "would_send" });
      }
      continue;
    }
    const [claim] = await db
      .update(circuitBreakers)
      .set({ notifiedAt: now })
      .where(
        and(
          eq(circuitBreakers.id, alert.breaker.id),
          isNull(circuitBreakers.notifiedAt),
        ),
      )
      .returning({ id: circuitBreakers.id });
    // Another run claimed it after this one looked.
    if (!claim) continue;

    const message = circuitMessage(alert, now);
    let delivered = false;
    for (const channel of channels) {
      const delivery = await postToChannel(channel, config, message, {
        ...options,
        now,
      });
      if (delivery.ok) delivered = true;
      results.push({
        alert,
        channel,
        outcome: delivery.ok ? "sent" : "failed",
        ...(!delivery.ok && { error: delivery.error }),
      });
    }
    if (!delivered) {
      await db
        .update(circuitBreakers)
        .set({ notifiedAt: null })
        .where(eq(circuitBreakers.id, alert.breaker.id));
    }
  }
  return results;
}
