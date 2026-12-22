-- Every constraint is checked against existing rows as it is added. If a row
-- breaks one, the whole migration rolls back and nothing changes.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
ALTER TABLE "conference_sports" ADD CONSTRAINT "conference_sports_conference_id_conferences_id_fk" FOREIGN KEY ("conference_id") REFERENCES "public"."conferences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conference_sports" ADD CONSTRAINT "conference_sports_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conferences" ADD CONSTRAINT "conferences_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "division_sports" ADD CONSTRAINT "division_sports_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "division_sports" ADD CONSTRAINT "division_sports_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "divisions" ADD CONSTRAINT "divisions_parent_division_id_divisions_id_fk" FOREIGN KEY ("parent_division_id") REFERENCES "public"."divisions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_conference_affiliations" ADD CONSTRAINT "school_conference_affiliations_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_conference_affiliations" ADD CONSTRAINT "school_conference_affiliations_sport_id_sports_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "school_conference_affiliations" ADD CONSTRAINT "school_conference_affiliations_conference_id_conferences_id_fk" FOREIGN KEY ("conference_id") REFERENCES "public"."conferences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rating_pool_members_conference_id_index" ON "rating_pool_members" USING btree ("conference_id");--> statement-breakpoint
CREATE INDEX "rating_snapshots_conference_id_index" ON "rating_snapshots" USING btree ("conference_id");--> statement-breakpoint
CREATE INDEX "school_conference_affiliations_subdivision_override_id_index" ON "school_conference_affiliations" USING btree ("subdivision_override_id");--> statement-breakpoint
ALTER TABLE "ballot_entries" ADD CONSTRAINT "ballot_entries_rank_check" CHECK ("ballot_entries"."rank" between 1 and 25);--> statement-breakpoint
ALTER TABLE "ballot_entries" ADD CONSTRAINT "ballot_entries_points_check" CHECK ("ballot_entries"."points" = 26 - "ballot_entries"."rank");--> statement-breakpoint
-- Only production has this function (Clerk's JWT helper, added by hand). A
-- fixed search_path stops a caller's own schema from shadowing what it calls.
DO $$
BEGIN
  IF to_regprocedure('public.requesting_user_id()') IS NOT NULL THEN
    ALTER FUNCTION public.requesting_user_id() SET search_path = public, pg_temp;
  END IF;
END
$$;
