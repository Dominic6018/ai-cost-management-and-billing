CREATE TABLE "reconciliation_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"day" date,
	"model" text NOT NULL,
	"billed_usd" numeric(14, 6) NOT NULL,
	"recorded_usd" numeric(14, 6) NOT NULL,
	"diff_usd" numeric(14, 6) NOT NULL,
	"status" text NOT NULL,
	CONSTRAINT "reconciliation_lines_valid" CHECK ("reconciliation_lines"."kind" in ('tokens', 'web_search', 'other')
        and "reconciliation_lines"."status" in ('matched', 'different', 'pending', 'unsupported')
        and ("reconciliation_lines"."day" is null) = ("reconciliation_lines"."kind" <> 'tokens')
        and "reconciliation_lines"."diff_usd" = "reconciliation_lines"."recorded_usd" - "reconciliation_lines"."billed_usd")
);
--> statement-breakpoint
CREATE TABLE "reconciliation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"tolerance_percent" numeric(6, 2) NOT NULL,
	"status" text NOT NULL,
	"billed_usd" numeric(14, 6) NOT NULL,
	"recorded_usd" numeric(14, 6) NOT NULL,
	"unsupported_usd" numeric(14, 6) NOT NULL,
	"source" text NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reconciliation_runs_valid" CHECK ("reconciliation_runs"."provider" in ('anthropic', 'openai', 'google')
        and "reconciliation_runs"."status" in ('matched', 'different', 'pending')
        and "reconciliation_runs"."source" in ('api', 'file')
        and "reconciliation_runs"."period_to" > "reconciliation_runs"."period_from"
        and "reconciliation_runs"."tolerance_percent" >= 0)
);
--> statement-breakpoint
ALTER TABLE "reconciliation_lines" ADD CONSTRAINT "reconciliation_lines_run_id_reconciliation_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."reconciliation_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reconciliation_lines_run_idx" ON "reconciliation_lines" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliation_runs_period_idx" ON "reconciliation_runs" USING btree ("provider","period_from","period_to");--> statement-breakpoint
CREATE INDEX "reconciliation_runs_ran_at_idx" ON "reconciliation_runs" USING btree ("ran_at");