/** Cache tags for Next.js `"use cache"` bowl projection data on the public web app. */

export const BOWLS_CACHE_TAG = "bowls";

/** A season's pages: landing, projection list, every projection's page. */
export function bowlSeasonTag(sport: string, year: number) {
  return `bowls:${sport}:${year}`;
}

/** One projection, wherever it is rendered (its page, an article embed). */
export function bowlProjectionTag(projectionId: string) {
  return `bowls:projection:${projectionId}`;
}

/** Tags to expire after a change the public can see. */
export function bowlInvalidationTags(input: {
  sportSlug: string;
  year: number;
  /** Omit for a change to the whole season (its bowl list). */
  projectionId?: string;
}) {
  return [
    BOWLS_CACHE_TAG,
    bowlSeasonTag(input.sportSlug, input.year),
    ...(input.projectionId ? [bowlProjectionTag(input.projectionId)] : []),
  ];
}
