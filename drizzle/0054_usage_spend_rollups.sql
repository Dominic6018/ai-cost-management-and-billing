CREATE TABLE "usage_spend_rollups" (
	"project_id" uuid NOT NULL,
	"month" date NOT NULL,
	"customer_id" text NOT NULL,
	"cost_usd" numeric(18, 6) DEFAULT '0' NOT NULL,
	"events" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "usage_spend_rollups_project_id_month_customer_id_pk" PRIMARY KEY("project_id","month","customer_id")
);
--> statement-breakpoint
ALTER TABLE "usage_spend_rollups" ADD CONSTRAINT "usage_spend_rollups_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usage_spend_rollups_customer_idx" ON "usage_spend_rollups" USING btree ("customer_id","month");--> statement-breakpoint
-- Keeps usage_spend_rollups in step with usage_events, in the same
-- transaction as the change. Usage deleted by a project's cascade is
-- skipped (pg_trigger_depth() > 1): that project's rollups cascade away too.
CREATE FUNCTION "usage_events_rollup"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    UPDATE "usage_spend_rollups"
    SET "cost_usd" = "cost_usd" - coalesce(OLD."cost_usd", 0),
        "events" = "events" - 1
    WHERE "project_id" = OLD."project_id"
      AND "month" = (date_trunc('month', OLD."occurred_at" AT TIME ZONE 'UTC'))::date
      AND "customer_id" = coalesce(OLD."customer_id", '');
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    INSERT INTO "usage_spend_rollups" ("project_id", "month", "customer_id", "cost_usd", "events")
    VALUES (
      NEW."project_id",
      (date_trunc('month', NEW."occurred_at" AT TIME ZONE 'UTC'))::date,
      coalesce(NEW."customer_id", ''),
      coalesce(NEW."cost_usd", 0),
      1
    )
    ON CONFLICT ("project_id", "month", "customer_id") DO UPDATE
    SET "cost_usd" = "usage_spend_rollups"."cost_usd" + EXCLUDED."cost_usd",
        "events" = "usage_spend_rollups"."events" + 1;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- TRUNCATE skips row triggers, so it empties the rollups as well.
CREATE FUNCTION "usage_events_rollup_truncate"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  TRUNCATE "usage_spend_rollups";
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- No usage is stored between the trigger appearing and the backfill below,
-- so nothing is counted twice or missed. Held until the migration commits.
LOCK TABLE "usage_events" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint
CREATE TRIGGER "usage_events_rollup" AFTER INSERT OR DELETE OR UPDATE OF "project_id", "occurred_at", "customer_id", "cost_usd" ON "usage_events" FOR EACH ROW EXECUTE FUNCTION "usage_events_rollup"();--> statement-breakpoint
CREATE TRIGGER "usage_events_rollup_truncate" AFTER TRUNCATE ON "usage_events" FOR EACH STATEMENT EXECUTE FUNCTION "usage_events_rollup_truncate"();--> statement-breakpoint
-- Backfill from the usage already stored.
INSERT INTO "usage_spend_rollups" ("project_id", "month", "customer_id", "cost_usd", "events")
SELECT "project_id",
       (date_trunc('month', "occurred_at" AT TIME ZONE 'UTC'))::date,
       coalesce("customer_id", ''),
       coalesce(sum("cost_usd"), 0),
       count(*)
FROM "usage_events"
GROUP BY 1, 2, 3;
