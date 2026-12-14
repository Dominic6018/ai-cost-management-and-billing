CREATE TABLE "circuit_breakers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"scope_key" text NOT NULL,
	"state" text NOT NULL,
	"mode" text NOT NULL,
	"reasons" jsonb NOT NULL,
	"evidence" jsonb NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"retry_at" timestamp with time zone,
	"half_open_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"trips" integer DEFAULT 1 NOT NULL,
	"notified_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "circuit_breakers_valid" CHECK ("circuit_breakers"."scope" in ('project', 'customer', 'run') AND "circuit_breakers"."state" in ('closed', 'open', 'half_open') AND "circuit_breakers"."mode" in ('monitor', 'enforce') AND ("circuit_breakers"."scope" = 'project') = ("circuit_breakers"."scope_key" = '') AND "circuit_breakers"."trips" > 0)
);
--> statement-breakpoint
ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_action_valid";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "breaker_mode" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "breaker_window_seconds" integer DEFAULT 300 NOT NULL;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "breaker_max_window_spend_usd" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "breaker_max_window_requests" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "breaker_max_step_usd" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "breaker_cooldown_seconds" integer DEFAULT 600 NOT NULL;--> statement-breakpoint
ALTER TABLE "circuit_breakers" ADD CONSTRAINT "circuit_breakers_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "circuit_breakers_scope_idx" ON "circuit_breakers" USING btree ("project_id","scope","scope_key");--> statement-breakpoint
CREATE INDEX "circuit_breakers_open_idx" ON "circuit_breakers" USING btree ("project_id") WHERE "circuit_breakers"."state" <> 'closed';--> statement-breakpoint
CREATE INDEX "budget_reservations_project_customer_idx" ON "budget_reservations" USING btree ("project_id","customer_id","created_at") WHERE "budget_reservations"."customer_id" is not null;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_action_valid" CHECK ("audit_log"."action" in ('project.created', 'project.updated', 'price.added', 'price.ended', 'account.created', 'account.role_changed', 'account.password_reset', 'account.sessions_revoked', 'api_key.created', 'api_key.revoked', 'organization.created', 'account.organization_changed', 'usage.repriced', 'billing.customer_created', 'billing.adjusted', 'billing.reversed', 'billing.plan_created', 'billing.subscribed', 'billing.unsubscribed', 'billing.charged', 'billing.credit_granted', 'billing.credits_applied', 'billing.credit_refunded', 'billing.stripe_invoiced', 'billing.stripe_paid', 'account.invited', 'account.invitation_revoked', 'billing.portal_link_created', 'billing.portal_link_revoked', 'billing.customer_email_set', 'account.password_reset_link_created', 'unit_price.added', 'unit_price.ended', 'run.stopped', 'run.resumed', 'circuit.opened', 'circuit.closed', 'circuit.reset'));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_breaker_valid" CHECK ("projects"."breaker_mode" in ('off', 'monitor', 'enforce') AND "projects"."breaker_window_seconds" > 0 AND "projects"."breaker_cooldown_seconds" > 0 AND ("projects"."breaker_max_window_spend_usd" IS NULL OR "projects"."breaker_max_window_spend_usd" >= 0) AND ("projects"."breaker_max_window_requests" IS NULL OR "projects"."breaker_max_window_requests" > 0) AND ("projects"."breaker_max_step_usd" IS NULL OR "projects"."breaker_max_step_usd" >= 0));