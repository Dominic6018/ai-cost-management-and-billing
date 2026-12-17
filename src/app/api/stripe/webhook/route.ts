import { db } from "@/db";
import { recordStripeEvent } from "@/db/stripe-webhooks";
import {
  createStripeClient,
  lookupRefund,
  parseStripeConfig,
} from "@/lib/stripe";
import { createStripeWebhookHandler } from "./handler";

export const POST = createStripeWebhookHandler({
  // Read per request, so setting it needs no code change.
  secret: () => process.env.STRIPE_WEBHOOK_SECRET,
  record: (event, invoice, refund) =>
    recordStripeEvent(db, event, invoice, refund),
  // Only a live key can read a live refund.
  lookupRefund: async (refundId) => {
    const config = parseStripeConfig(process.env);
    if (!config.enabled || config.mode !== "live") return null;
    return lookupRefund(createStripeClient(config), refundId);
  },
});
