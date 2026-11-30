CREATE TABLE "customer_limit_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"period" text NOT NULL,
	"threshold_percent" integer NOT NULL,
	"channel" text NOT NULL,
	"spent_usd" numeric(14, 6) NOT NULL,
	"limit_usd" numeric(14, 6) NOT NULL,
	"notified_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_limit_notifications_period_valid" CHECK ("customer_limit_notifications"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "customer_limit_notifications_threshold_valid" CHECK ("customer_limit_notifications"."threshold_percent" in (80, 100)),
	CONSTRAINT "customer_limit_notifications_channel_valid" CHECK ("customer_limit_notifications"."channel" in ('webhook', 'slack', 'email'))
);
--> statement-breakpoint
ALTER TABLE "customer_limit_notifications" ADD CONSTRAINT "customer_limit_notifications_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_limit_notifications" ADD CONSTRAINT "customer_limit_notifications_customer_id_billing_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."billing_customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_limit_notifications_once_idx" ON "customer_limit_notifications" USING btree ("customer_id","period","threshold_percent","channel");