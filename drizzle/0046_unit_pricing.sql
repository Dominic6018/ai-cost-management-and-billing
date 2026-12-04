CREATE TABLE "model_unit_pricing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" "provider" NOT NULL,
	"model" text NOT NULL,
	"service_tier" text DEFAULT 'standard' NOT NULL,
	"unit" text NOT NULL,
	"image_tier" text DEFAULT '' NOT NULL,
	"rate_usd" numeric(12, 6) NOT NULL,
	"effective_from" timestamp with time zone DEFAULT now() NOT NULL,
	"effective_to" timestamp with time zone,
	"source_url" text NOT NULL,
	"checked_on" date NOT NULL,
	"recorded_by" uuid,
	"end_source_url" text,
	"end_checked_on" date,
	"ended_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "model_unit_pricing_service_tier_valid" CHECK ("model_unit_pricing"."service_tier" in ('standard', 'flex', 'fast')),
	CONSTRAINT "model_unit_pricing_unit_valid" CHECK ("model_unit_pricing"."unit" in ('image', 'megapixel', 'second', 'request')),
	CONSTRAINT "model_unit_pricing_image_tier_valid" CHECK (("model_unit_pricing"."unit" = 'image' AND "model_unit_pricing"."image_tier" ~ '^([a-z0-9][a-z0-9._-]{0,39})?$') OR ("model_unit_pricing"."unit" <> 'image' AND "model_unit_pricing"."image_tier" = '')),
	CONSTRAINT "model_unit_pricing_rate_non_negative" CHECK ("model_unit_pricing"."rate_usd" >= 0),
	CONSTRAINT "model_unit_pricing_source_url_http" CHECK ("model_unit_pricing"."source_url" ~ '^https?://'),
	CONSTRAINT "model_unit_pricing_end_source_url_http" CHECK ("model_unit_pricing"."end_source_url" IS NULL OR "model_unit_pricing"."end_source_url" ~ '^https?://'),
	CONSTRAINT "model_unit_pricing_effective_range" CHECK ("model_unit_pricing"."effective_to" IS NULL OR "model_unit_pricing"."effective_to" > "model_unit_pricing"."effective_from")
);
--> statement-breakpoint
ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_action_valid";--> statement-breakpoint
ALTER TABLE "usage_events" DROP CONSTRAINT "usage_events_pricing_status_valid";--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "image_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "image_tier" text;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "megapixels" numeric(14, 6) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "compute_seconds" numeric(14, 6) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "request_units" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "unit_cost_usd" numeric(14, 6) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "model_unit_pricing" ADD CONSTRAINT "model_unit_pricing_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "model_unit_pricing" ADD CONSTRAINT "model_unit_pricing_ended_by_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "model_unit_pricing_key_from_idx" ON "model_unit_pricing" USING btree ("provider","model","service_tier","unit","image_tier","effective_from");--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_action_valid" CHECK ("audit_log"."action" in ('project.created', 'project.updated', 'price.added', 'price.ended', 'account.created', 'account.role_changed', 'account.password_reset', 'account.sessions_revoked', 'api_key.created', 'api_key.revoked', 'organization.created', 'account.organization_changed', 'usage.repriced', 'billing.customer_created', 'billing.adjusted', 'billing.reversed', 'billing.plan_created', 'billing.subscribed', 'billing.unsubscribed', 'billing.charged', 'billing.credit_granted', 'billing.credits_applied', 'billing.credit_refunded', 'billing.stripe_invoiced', 'billing.stripe_paid', 'account.invited', 'account.invitation_revoked', 'billing.portal_link_created', 'billing.portal_link_revoked', 'billing.customer_email_set', 'account.password_reset_link_created', 'unit_price.added', 'unit_price.ended'));--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_units_valid" CHECK ("usage_events"."image_count" >= 0 AND "usage_events"."megapixels" >= 0 AND "usage_events"."compute_seconds" >= 0 AND "usage_events"."request_units" >= 0 AND "usage_events"."unit_cost_usd" >= 0 AND "usage_events"."unit_cost_usd" + "usage_events"."web_search_cost_usd" <= coalesce("usage_events"."cost_usd", 0) AND ("usage_events"."image_tier" IS NULL OR ("usage_events"."image_count" > 0 AND "usage_events"."image_tier" ~ '^[a-z0-9][a-z0-9._-]{0,39}$')));--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_pricing_status_valid" CHECK (("usage_events"."pricing_status" = 'priced' and "usage_events"."cost_usd" is not null and "usage_events"."unpriced_reason" is null) or ("usage_events"."pricing_status" = 'unpriced' and "usage_events"."cost_usd" is null and "usage_events"."unpriced_reason" is not null and "usage_events"."unpriced_reason" in ('no_pricing', 'no_tier_pricing', 'no_batch_pricing', 'no_audio_pricing', 'no_web_search_pricing', 'no_unit_pricing')));