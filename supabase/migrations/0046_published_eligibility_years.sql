ALTER TABLE "published_wire_players" ADD COLUMN "eligibility_years" smallint;--> statement-breakpoint
-- Fill the new column for players already published. A player with changes
-- still waiting for a push gets it from that push instead, so the tracker
-- never shows an edit before it's published.
UPDATE "published_wire_players" w
SET "eligibility_years" = r."eligibility_years"
FROM "recruitments" r, "players" p
WHERE r."id" = w."recruitment_id"
  AND p."id" = w."player_id"
  AND p."pending_since" IS NULL
  AND r."eligibility_years" IS NOT NULL;
