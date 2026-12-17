CREATE TABLE "alert_recipients" (
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_recipients_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_action_valid";--> statement-breakpoint
ALTER TABLE "budget_notifications" DROP CONSTRAINT "budget_notifications_channel_valid";--> statement-breakpoint
ALTER TABLE "customer_limit_notifications" DROP CONSTRAINT "customer_limit_notifications_channel_valid";--> statement-breakpoint
ALTER TABLE "spend_signal_notifications" DROP CONSTRAINT "spend_signal_notifications_channel_valid";--> statement-breakpoint
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- The foreign key below needs this index, so it comes first.
CREATE UNIQUE INDEX "users_id_organization_idx" ON "users" USING btree ("id","organization_id");--> statement-breakpoint
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_user_id_organization_id_users_id_organization_id_fk" FOREIGN KEY ("user_id","organization_id") REFERENCES "public"."users"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_action_valid" CHECK ("audit_log"."action" in ('project.created', 'project.updated', 'price.added', 'price.ended', 'account.created', 'account.role_changed', 'account.password_reset', 'account.sessions_revoked', 'api_key.created', 'api_key.revoked', 'organization.created', 'account.organization_changed', 'usage.repriced', 'billing.customer_created', 'billing.adjusted', 'billing.reversed', 'billing.plan_created', 'billing.subscribed', 'billing.unsubscribed', 'billing.charged', 'billing.credit_granted', 'billing.credits_applied', 'billing.credit_refunded', 'billing.stripe_invoiced', 'billing.stripe_paid', 'account.invited', 'account.invitation_revoked', 'billing.portal_link_created', 'billing.portal_link_revoked', 'billing.customer_email_set', 'account.password_reset_link_created', 'unit_price.added', 'unit_price.ended', 'run.stopped', 'run.resumed', 'circuit.opened', 'circuit.closed', 'circuit.reset', 'billing.usage_trued_up', 'organization.alert_recipients_changed'));--> statement-breakpoint
ALTER TABLE "budget_notifications" ADD CONSTRAINT "budget_notifications_channel_valid" CHECK ("budget_notifications"."channel" in ('webhook', 'slack', 'email', 'team_email'));--> statement-breakpoint
ALTER TABLE "customer_limit_notifications" ADD CONSTRAINT "customer_limit_notifications_channel_valid" CHECK ("customer_limit_notifications"."channel" in ('webhook', 'slack', 'email', 'team_email'));--> statement-breakpoint
ALTER TABLE "spend_signal_notifications" ADD CONSTRAINT "spend_signal_notifications_channel_valid" CHECK ("spend_signal_notifications"."channel" in ('webhook', 'slack', 'email', 'team_email'));