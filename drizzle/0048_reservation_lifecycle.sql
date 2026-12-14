ALTER TABLE "budget_reservations" DROP CONSTRAINT "budget_reservations_status_valid";--> statement-breakpoint
ALTER TABLE "budget_reservations" ADD COLUMN "usage_event_id" uuid;--> statement-breakpoint
ALTER TABLE "budget_reservations" ADD CONSTRAINT "budget_reservations_usage_event_id_usage_events_id_fk" FOREIGN KEY ("usage_event_id") REFERENCES "public"."usage_events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_reservations_awaiting_price_idx" ON "budget_reservations" USING btree ("project_id") WHERE "budget_reservations"."status" = 'awaiting_price';--> statement-breakpoint
CREATE INDEX "budget_reservations_customer_awaiting_price_idx" ON "budget_reservations" USING btree ("customer_id") WHERE "budget_reservations"."status" = 'awaiting_price' and "budget_reservations"."customer_id" is not null;--> statement-breakpoint
CREATE INDEX "budget_reservations_usage_event_idx" ON "budget_reservations" USING btree ("usage_event_id") WHERE "budget_reservations"."usage_event_id" is not null;--> statement-breakpoint
CREATE INDEX "budget_reservations_project_created_idx" ON "budget_reservations" USING btree ("project_id","created_at");--> statement-breakpoint
ALTER TABLE "budget_reservations" ADD CONSTRAINT "budget_reservations_status_valid" CHECK ("budget_reservations"."status" in ('held', 'released', 'settled', 'awaiting_price'));