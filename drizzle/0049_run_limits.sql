CREATE TABLE "run_stops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"run_id" text NOT NULL,
	"reason" text NOT NULL,
	"details" jsonb NOT NULL,
	"stopped_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resumed_at" timestamp with time zone,
	"resumed_by" text,
	CONSTRAINT "run_stops_reason_valid" CHECK ("run_stops"."reason" in ('run_budget', 'run_steps', 'run_duration')),
	CONSTRAINT "run_stops_resumed_valid" CHECK (("run_stops"."resumed_at" is null) = ("run_stops"."resumed_by" is null))
);
--> statement-breakpoint
ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_action_valid";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "run_max_steps" integer;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "run_max_seconds" integer;--> statement-breakpoint
ALTER TABLE "run_stops" ADD CONSTRAINT "run_stops_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "run_stops_active_idx" ON "run_stops" USING btree ("project_id","run_id") WHERE "run_stops"."resumed_at" is null;--> statement-breakpoint
CREATE INDEX "run_stops_project_stopped_idx" ON "run_stops" USING btree ("project_id","stopped_at");--> statement-breakpoint
CREATE INDEX "budget_reservations_project_run_idx" ON "budget_reservations" USING btree ("project_id","run_id","created_at") WHERE "budget_reservations"."run_id" is not null;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_action_valid" CHECK ("audit_log"."action" in ('project.created', 'project.updated', 'price.added', 'price.ended', 'account.created', 'account.role_changed', 'account.password_reset', 'account.sessions_revoked', 'api_key.created', 'api_key.revoked', 'organization.created', 'account.organization_changed', 'usage.repriced', 'billing.customer_created', 'billing.adjusted', 'billing.reversed', 'billing.plan_created', 'billing.subscribed', 'billing.unsubscribed', 'billing.charged', 'billing.credit_granted', 'billing.credits_applied', 'billing.credit_refunded', 'billing.stripe_invoiced', 'billing.stripe_paid', 'account.invited', 'account.invitation_revoked', 'billing.portal_link_created', 'billing.portal_link_revoked', 'billing.customer_email_set', 'account.password_reset_link_created', 'unit_price.added', 'unit_price.ended', 'run.stopped', 'run.resumed'));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_run_limits_positive" CHECK (("projects"."run_max_steps" IS NULL OR "projects"."run_max_steps" > 0) AND ("projects"."run_max_seconds" IS NULL OR "projects"."run_max_seconds" > 0));