/**
 * Notifications to the operator when a customer nears or reaches their
 * plan's monthly usage limit: at 80%, so there's time to talk to them or
 * suggest a bigger plan, and at 100%, when budget checks start refusing
 * their requests. They go to the budget-alert destinations, never to the
 * customer: the limit is in the operator's AI cost.
 */

import { microsToDecimal, toMicros } from "./budget";
import {
  alertPeriod,
  emailMessage,
  postToChannel,
  slackEscape,
  usd,
  type AlertConfig,
  type ChannelMessage,
  type DeliveryOptions,
  type DeliveryResult,
} from "./budget-notifications";
import type { EmailContent } from "./email";
import type { AlertChannel } from "@/db/schema";

export const CUSTOMER_LIMIT_EVENT = "customer.limit_threshold_reached";

export const CUSTOMER_LIMIT_THRESHOLDS = [80, 100] as const;
export type CustomerLimitThreshold = (typeof CUSTOMER_LIMIT_THRESHOLDS)[number];

/** A customer on a plan with a usage limit, and their month so far. */
export interface CustomerLimitUsage {
  customer: {
    id: string;
    externalId: string;
    name: string;
    organizationId: string;
  };
  plan: { slug: string; name: string };
  /** Exact decimal strings: the plan's limit and this month's AI cost. */
  limitUsd: string;
  spentUsd: string;
}

export interface CustomerLimitAlert extends CustomerLimitUsage {
  /** The UTC month, e.g. "2026-11". */
  period: string;
  /** The highest threshold reached; only that one is announced. */
  thresholdPercent: CustomerLimitThreshold;
  /** e.g. "82.5%", rounded down so it never reads 100% early. */
  usedPercent: string;
}

/** Spend as a share of the limit, rounded down to a tenth of a percent. */
export function usedPercent(spentMicros: bigint, limitMicros: bigint): string {
  const permille = (spentMicros * 1000n) / limitMicros;
  return `${permille / 10n}.${permille % 10n}%`;
}

/**
 * One alert per customer at or above a threshold this month, at the
 * highest threshold reached. A limit of $0 refuses everything already,
 * so it isn't announced.
 */
export function planCustomerLimitAlerts(
  rows: CustomerLimitUsage[],
  now: Date,
): CustomerLimitAlert[] {
  const period = alertPeriod(now);
  const alerts: CustomerLimitAlert[] = [];
  for (const row of rows) {
    const limit = toMicros(row.limitUsd);
    const spent = toMicros(row.spentUsd);
    if (limit <= 0n) continue;
    const threshold: CustomerLimitThreshold | null =
      spent >= limit ? 100 : spent * 100n >= limit * 80n ? 80 : null;
    if (threshold === null) continue;
    alerts.push({
      ...row,
      limitUsd: microsToDecimal(limit),
      spentUsd: microsToDecimal(spent),
      period,
      thresholdPercent: threshold,
      usedPercent: usedPercent(spent, limit),
    });
  }
  return alerts;
}

/** The webhook's JSON body; amounts are exact decimal strings. */
export function customerLimitWebhookPayload(
  alert: CustomerLimitAlert,
  sentAt: Date,
) {
  return {
    type: CUSTOMER_LIMIT_EVENT,
    customer: {
      externalId: alert.customer.externalId,
      name: alert.customer.name,
    },
    plan: alert.plan,
    period: alert.period,
    thresholdPercent: alert.thresholdPercent,
    status: alert.thresholdPercent === 100 ? "reached" : "warning",
    spentUsd: alert.spentUsd,
    limitUsd: alert.limitUsd,
    usedPercent: alert.usedPercent,
    sentAt: sentAt.toISOString(),
  };
}

/** The alert as a sentence, with the customer's name already formatted. */
function sentence(alert: CustomerLimitAlert, name: string): string {
  const limit = usd(alert.limitUsd);
  const spent = usd(alert.spentUsd);
  const who = `${name} (${alert.customer.externalId})`;
  return alert.thresholdPercent === 100
    ? `${who} has reached the ${alert.plan.name} plan's ${limit} monthly usage limit for ${alert.period}: ${spent} of AI cost (${alert.usedPercent}). Budget checks now refuse their requests until next month or a bigger plan.`
    : `${who} has used ${alert.usedPercent} of the ${alert.plan.name} plan's ${limit} monthly usage limit for ${alert.period}: ${spent} of AI cost. Budget checks will refuse their requests at the limit.`;
}

export function customerLimitSlackPayload(alert: CustomerLimitAlert): {
  text: string;
} {
  const name = `*${slackEscape(alert.customer.name)}*`;
  const icon = alert.thresholdPercent === 100 ? ":no_entry:" : ":hourglass:";
  return { text: `${icon} ${sentence(alert, name)}` };
}

export function customerLimitEmail(alert: CustomerLimitAlert): EmailContent {
  const { name } = alert.customer;
  return emailMessage(
    alert.thresholdPercent === 100
      ? `${name}: usage limit reached for ${alert.period}`
      : `${name}: ${alert.usedPercent} of their usage limit used for ${alert.period}`,
    sentence(alert, name),
  );
}

export function customerLimitMessage(
  alert: CustomerLimitAlert,
  now: Date,
): ChannelMessage {
  return {
    event: CUSTOMER_LIMIT_EVENT,
    webhookBody: customerLimitWebhookPayload(alert, now),
    slackBody: customerLimitSlackPayload(alert),
    email: customerLimitEmail(alert),
  };
}

/** Sends one alert to one channel. Never throws. */
export function deliverCustomerLimitAlert(
  alert: CustomerLimitAlert,
  channel: AlertChannel,
  config: AlertConfig,
  options: DeliveryOptions = {},
): Promise<DeliveryResult> {
  const now = options.now ?? new Date();
  return postToChannel(channel, config, customerLimitMessage(alert, now), {
    ...options,
    now,
  });
}
