-- The push now carries each high school's own city and state, so a school's
-- town no longer reads as the player's hometown. Queue every published player
-- with a high school for the next push so their page and wire rows pick it up.
-- Run after the code that publishes those fields is live: a push from the old
-- code would clear the queue without them.
UPDATE "players" p
SET "pending_since" = coalesce(p."pending_since", now())
WHERE p."high_school_id" IS NOT NULL
  AND p."merged_into_id" IS NULL
  AND EXISTS (
    SELECT 1 FROM "published_players" pp
    WHERE pp."player_id" = p."id" AND pp."redirect_to_player_id" IS NULL
  );
