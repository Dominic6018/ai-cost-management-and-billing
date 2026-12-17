import type { WebhookOutcome } from "@/db/stripe-webhooks";
import type { RefundLookup } from "@/lib/stripe";
import {
  parseStripeEvent,
  verifyStripeSignature,
  type InvoiceEvent,
  type StripeEvent,
} from "@/lib/stripe-webhook";

/** Largest accepted event; Stripe's are far smaller. */
export const MAX_BODY_BYTES = 256 * 1024;

export interface StripeWebhookDeps {
  /** The endpoint's signing secret; off without one. */
  secret: () => string | undefined;
  record: (
    event: StripeEvent,
    invoice: InvoiceEvent | null,
    refund: RefundLookup | null,
  ) => Promise<WebhookOutcome>;
  /**
   * Reads a live refund back from Stripe; null when the app has no live
   * Stripe key to read it with. Throws when Stripe can't be reached.
   */
  lookupRefund?: (refundId: string) => Promise<RefundLookup | null>;
  now?: () => Date;
}

const error = (status: number, code: string, message: string) =>
  Response.json(
    { error: { code, message } },
    { status, headers: { "cache-control": "no-store" } },
  );

/**
 * `POST /api/stripe/webhook`: Stripe's invoice events, verified by their
 * signature and recorded once. Answers 2xx for anything it accepts, even
 * events it ignores, so Stripe doesn't retry them; a failure to record
 * is a 500, which Stripe retries. A live refund event is read back from
 * Stripe first; if that fails, nothing is recorded and the 500 makes
 * Stripe send it again.
 */
export function createStripeWebhookHandler(deps: StripeWebhookDeps) {
  return async function handleStripeWebhook(request: Request) {
    const secret = deps.secret()?.trim();
    if (!secret) {
      return error(404, "not_configured", "Stripe webhooks aren't set up");
    }
    if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
      return error(413, "payload_too_large", "Request body too large");
    }
    // The signature covers the exact bytes, so verify the raw text.
    const body = await request.text();
    if (new TextEncoder().encode(body).length > MAX_BODY_BYTES) {
      return error(413, "payload_too_large", "Request body too large");
    }
    const check = verifyStripeSignature(
      body,
      request.headers.get("stripe-signature"),
      secret,
      deps.now?.() ?? new Date(),
    );
    if (!check.ok) {
      return error(400, "invalid_signature", `Signature ${check.reason}`);
    }
    const parsed = parseStripeEvent(body);
    if (!parsed.ok) {
      return error(400, "invalid_event", "Not a Stripe event");
    }
    let refund: RefundLookup | null = null;
    // Only live refunds can change the ledger, so only they're read back.
    if (parsed.refundId && parsed.event.livemode && deps.lookupRefund) {
      try {
        refund = await deps.lookupRefund(parsed.refundId);
      } catch (cause) {
        console.error(
          `Couldn't read refund ${parsed.refundId} from Stripe:`,
          cause instanceof Error ? cause.message : cause,
        );
        return error(
          500,
          "stripe_unavailable",
          "Couldn't read the refund from Stripe; retry later",
        );
      }
    }
    const result = await deps.record(parsed.event, parsed.invoice, refund);
    return Response.json(
      { received: true, ...result },
      { headers: { "cache-control": "no-store" } },
    );
  };
}
