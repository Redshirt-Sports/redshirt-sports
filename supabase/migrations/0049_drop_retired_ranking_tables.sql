-- The poll engine backfill stamped poll_rankings.created_at with the day it ran.
-- The site shows that column as a week's publish date and the sitemap uses it as
-- lastmod, so bring the original dates across before their only copy is dropped.
-- Rows already dated at or before the original are left alone.
UPDATE "poll_rankings" AS ranking
SET "created_at" = legacy."created_at"
FROM "weekly_final_rankings" AS legacy
JOIN "polls" AS poll
  ON poll."slug" = legacy."division"
  AND poll."sport_id" = COALESCE(
    legacy."sport_id",
    (SELECT "id" FROM "sports" WHERE "slug" = 'football')
  )
JOIN "seasons" AS season
  ON season."sport_id" = poll."sport_id" AND season."year" = legacy."year"
JOIN "season_types" AS season_type
  ON season_type."season_id" = season."id"
  -- Legacy week 0 is the preseason, 999 the final rankings.
  AND season_type."type" = CASE legacy."week" WHEN 0 THEN 1 WHEN 999 THEN 3 ELSE 2 END
JOIN "weeks" AS week
  ON week."season_type_id" = season_type."id"
  AND week."number" = CASE WHEN legacy."week" IN (0, 999) THEN 1 ELSE legacy."week" END
WHERE ranking."poll_id" = poll."id"
  AND ranking."week_id" = week."id"
  AND legacy."created_at" < ranking."created_at";--> statement-breakpoint
DROP TABLE "voter_ballot";--> statement-breakpoint
DROP TABLE "weekly_final_rankings";--> statement-breakpoint
DROP TABLE "weekly_team_rankings";