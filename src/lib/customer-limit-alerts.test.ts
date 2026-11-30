import { describe, expect, it } from "vitest";
import {
  customerLimitEmail,
  customerLimitSlackPayload,
  customerLimitWebhookPayload,
  planCustomerLimitAlerts,
  usedPercent,
  type CustomerLimitUsage,
} from "./customer-limit-alerts";

const NOW = new Date("2026-11-20T08:00:00Z");

const usage = (
  spentUsd: string,
  limitUsd = "60.000000",
): CustomerLimitUsage => ({
  customer: {
    id: "c-1",
    externalId: "cus_acme",
    name: "Acme <Labs>",
    organizationId: "o-1",
  },
  plan: { slug: "pro", name: "Pro" },
  limitUsd,
  spentUsd,
});

describe("planCustomerLimitAlerts", () => {
  it("is quiet below 80%", () => {
    expect(planCustomerLimitAlerts([usage("47.999999")], NOW)).toEqual([]);
  });

  it("warns from exactly 80%, and reports the limit reached from 100%", () => {
    const [warning] = planCustomerLimitAlerts([usage("48")], NOW);
    expect(warning).toMatchObject({
      period: "2026-11",
      thresholdPercent: 80,
      usedPercent: "80.0%",
      spentUsd: "48.000000",
    });
    const [reached] = planCustomerLimitAlerts([usage("60")], NOW);
    expect(reached).toMatchObject({
      thresholdPercent: 100,
      usedPercent: "100.0%",
    });
    // Straight past the limit: one alert, at 100%.
    expect(planCustomerLimitAlerts([usage("90")], NOW)).toHaveLength(1);
  });

  it("skips a $0 limit, which refuses everything already", () => {
    expect(planCustomerLimitAlerts([usage("5", "0")], NOW)).toEqual([]);
  });
});

describe("usedPercent", () => {
  it("rounds down, so it never reads 100% early", () => {
    expect(usedPercent(59_999_999n, 60_000_000n)).toBe("99.9%");
    expect(usedPercent(49_500_000n, 60_000_000n)).toBe("82.5%");
  });
});

describe("customer limit messages", () => {
  const [warning] = planCustomerLimitAlerts([usage("49.5")], NOW);
  const [reached] = planCustomerLimitAlerts([usage("61")], NOW);

  it("tell the operator who, which plan and how much", () => {
    expect(customerLimitEmail(warning)).toEqual({
      subject: "Acme <Labs>: 82.5% of their usage limit used for 2026-11",
      text: expect.stringContaining(
        "Acme <Labs> (cus_acme) has used 82.5% of the Pro plan's $60.00 monthly usage limit for 2026-11: $49.50 of AI cost.",
      ),
    });
    expect(customerLimitEmail(reached).subject).toBe(
      "Acme <Labs>: usage limit reached for 2026-11",
    );
  });

  it("escape Slack markup in names", () => {
    expect(customerLimitSlackPayload(warning).text).toContain(
      "*Acme &lt;Labs&gt;*",
    );
  });

  it("send exact amounts to the webhook", () => {
    expect(customerLimitWebhookPayload(reached, NOW)).toEqual({
      type: "customer.limit_threshold_reached",
      customer: { externalId: "cus_acme", name: "Acme <Labs>" },
      plan: { slug: "pro", name: "Pro" },
      period: "2026-11",
      thresholdPercent: 100,
      status: "reached",
      spentUsd: "61.000000",
      limitUsd: "60.000000",
      usedPercent: "101.6%",
      sentAt: "2026-11-20T08:00:00.000Z",
    });
  });
});
