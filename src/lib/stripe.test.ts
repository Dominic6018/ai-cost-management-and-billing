import { describe, expect, it, vi } from "vitest";
import {
  lookupRefund,
  REFUND_API_VERSION,
  createStripeClient,
  formEncode,
  microsToCents,
  parseStripeConfig,
  StripeError,
} from "./stripe";

// Made-up keys, shaped like Stripe's; assembled here so secret scanners
// don't mistake them for real ones.
const fake = (mode: string) =>
  ["sk", mode, "51FakeKeyForUnitTestsOnly"].join("_");
const TEST_KEY = fake("test");
const LIVE_KEY = fake("live");

describe("parseStripeConfig", () => {
  it("is off without a key, saying how to turn it on", () => {
    const config = parseStripeConfig({});
    expect(config).toMatchObject({ enabled: false });
    if (!config.enabled) expect(config.reason).toMatch(/STRIPE_SECRET_KEY/);
  });

  it("accepts test secret and restricted keys", () => {
    expect(parseStripeConfig({ STRIPE_SECRET_KEY: TEST_KEY })).toEqual({
      enabled: true,
      secretKey: TEST_KEY,
      mode: "test",
    });
    expect(
      parseStripeConfig({
        STRIPE_SECRET_KEY: ` ${["rk", "test", "abc123"].join("_")} `,
      }),
    ).toMatchObject({ enabled: true, mode: "test" });
  });

  it("refuses a live key unless live mode is asked for", () => {
    const refused = parseStripeConfig({ STRIPE_SECRET_KEY: LIVE_KEY });
    expect(refused).toMatchObject({ enabled: false });
    if (!refused.enabled) {
      expect(refused.reason).toMatch(/real money/);
      expect(refused.reason).not.toContain(LIVE_KEY);
    }
    expect(
      parseStripeConfig({
        STRIPE_SECRET_KEY: LIVE_KEY,
        STRIPE_ALLOW_LIVE: "1",
      }),
    ).toMatchObject({ enabled: false });
    expect(
      parseStripeConfig({
        STRIPE_SECRET_KEY: LIVE_KEY,
        STRIPE_ALLOW_LIVE: "true",
      }),
    ).toMatchObject({ enabled: true, mode: "live" });
  });

  it("refuses publishable keys and anything else, without echoing them", () => {
    for (const key of ["pk_test_abc123", "whsec_abc123", "not a key"]) {
      const config = parseStripeConfig({ STRIPE_SECRET_KEY: key });
      expect(config.enabled, key).toBe(false);
      if (!config.enabled) expect(config.reason).not.toContain(key);
    }
  });
});

describe("formEncode", () => {
  it("encodes nested objects the way Stripe reads them", () => {
    expect(
      formEncode({
        customer: "cus_1",
        amount: "4900",
        metadata: { ledger_entry_id: "e 1", empty: undefined },
        description: "Pro plan, 2026-10 & more",
      }),
    ).toBe(
      "customer=cus_1&amount=4900&metadata%5Bledger_entry_id%5D=e%201&description=Pro%20plan%2C%202026-10%20%26%20more",
    );
  });
});

describe("microsToCents", () => {
  it("rounds to whole cents, half away from zero", () => {
    expect(microsToCents(49_000_000n)).toBe(4900n);
    expect(microsToCents(17_500_001n)).toBe(1750n);
    expect(microsToCents(5_000n)).toBe(1n);
    expect(microsToCents(4_999n)).toBe(0n);
    expect(microsToCents(-2_505_000n)).toBe(-251n);
    expect(microsToCents(-4_999n)).toBe(0n);
  });
});

describe("createStripeClient", () => {
  const config = {
    enabled: true as const,
    secretKey: TEST_KEY,
    mode: "test" as const,
  };

  it("POSTs form data with the key and an idempotency key", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: "in_123", object: "invoice" })),
      );
    const client = createStripeClient(config, fetch);
    expect(
      await client.post(
        "/invoices",
        { customer: "cus_1" },
        "tracker-invoice-x",
      ),
    ).toMatchObject({ id: "in_123" });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.stripe.com/v1/invoices");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      authorization: `Bearer ${TEST_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
      "idempotency-key": "tracker-invoice-x",
    });
    expect(init.body).toBe("customer=cus_1");
  });

  it("turns Stripe errors and unreachable networks into StripeError", async () => {
    const refused = createStripeClient(
      config,
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              message: "No such customer: 'cus_x'",
              code: "resource_missing",
            },
          }),
          { status: 400 },
        ),
      ),
    );
    await expect(refused.post("/invoices", {}, "k")).rejects.toMatchObject({
      name: "StripeError",
      status: 400,
      code: "resource_missing",
      message: expect.stringContaining("No such customer"),
    });

    const offline = createStripeClient(
      config,
      vi.fn().mockRejectedValue(new TypeError("fetch failed")),
    );
    await expect(offline.post("/invoices", {}, "k")).rejects.toBeInstanceOf(
      StripeError,
    );

    // A 200 without an object is no better.
    const empty = createStripeClient(
      config,
      vi.fn().mockResolvedValue(new Response("{}")),
    );
    await expect(empty.post("/invoices", {}, "k")).rejects.toBeInstanceOf(
      StripeError,
    );
  });
});

describe("lookupRefund", () => {
  const config = {
    enabled: true as const,
    secretKey: LIVE_KEY,
    mode: "live" as const,
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status });

  it("reads the refund and the invoices its payment paid, with a pinned API version", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
      String(url).includes("/refunds/")
        ? json({
            id: "re_1",
            object: "refund",
            amount: 2000,
            currency: "usd",
            status: "succeeded",
            payment_intent: "pi_1",
          })
        : json({
            object: "list",
            data: [{ id: "inpay_1", invoice: "in_1" }],
            has_more: false,
          }),
    );
    expect(
      await lookupRefund(createStripeClient(config, fetch), "re_1"),
    ).toEqual({
      id: "re_1",
      status: "succeeded",
      amountCents: 2000n,
      currency: "usd",
      stripeInvoiceIds: ["in_1"],
    });
    const [refundUrl, refundInit] = fetch.mock.calls[0];
    expect(String(refundUrl)).toBe("https://api.stripe.com/v1/refunds/re_1");
    expect(refundInit?.method).toBe("GET");
    const [paymentsUrl, paymentsInit] = fetch.mock.calls[1];
    expect(String(paymentsUrl)).toBe(
      "https://api.stripe.com/v1/invoice_payments?payment%5Btype%5D=payment_intent&payment%5Bpayment_intent%5D=pi_1&limit=10",
    );
    for (const init of [refundInit, paymentsInit]) {
      expect((init?.headers as Record<string, string>)["stripe-version"]).toBe(
        REFUND_API_VERSION,
      );
    }
    expect(REFUND_API_VERSION).toBe("2025-03-31.basil");
  });

  it("finds no invoice for a refund without a payment intent", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({
        id: "re_2",
        amount: 100,
        currency: "usd",
        status: "pending",
        payment_intent: null,
      }),
    );
    expect(
      await lookupRefund(createStripeClient(config, fetch), "re_2"),
    ).toMatchObject({ status: "pending", stripeInvoiceIds: [] });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("throws when Stripe refuses or can't be reached", async () => {
    const refused = vi.fn<typeof globalThis.fetch>(async () =>
      json({ error: { message: "No such refund" } }, 404),
    );
    await expect(
      lookupRefund(createStripeClient(config, refused), "re_x"),
    ).rejects.toThrow(/No such refund/);
    const down = vi.fn<typeof globalThis.fetch>(async () => {
      throw new Error("ECONNRESET");
    });
    await expect(
      lookupRefund(createStripeClient(config, down), "re_x"),
    ).rejects.toThrow(/Couldn't reach Stripe/);
  });

  it("rejects a refund with an unexpected shape rather than guessing", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      json({ id: "re_3", amount: "20", currency: "usd", status: "succeeded" }),
    );
    await expect(
      lookupRefund(createStripeClient(config, fetch), "re_3"),
    ).rejects.toThrow(/unexpected/);
  });
});
