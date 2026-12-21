-- Wire rows now carry the player's reported years of eligibility left, but
-- rows published before that don't. Queue each player with such a row for the
-- next push so it's rewritten with the years. Run after the code that
-- publishes the field is live (it is, since 0046): a push from older code
-- would clear the queue without it.
UPDATE "players" p
SET "pending_since" = coalesce(p."pending_since", now())
WHERE p."merged_into_id" IS NULL
  AND EXISTS (
    SELECT 1 FROM "published_wire_events" w
    JOIN "recruitments" r ON r."id" = w."recruitment_id"
    WHERE w."player_id" = p."id"
      AND r."eligibility_years" IS NOT NULL
      AND NOT (w."row" ? 'eligibilityYears')
  );
