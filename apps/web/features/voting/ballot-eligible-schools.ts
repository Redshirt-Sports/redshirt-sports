import type { SportParam } from "@redshirt-sports/clients/espn";
import { cachedSanityRemote } from "@redshirt-sports/sanity/live";
import { ballotSchoolIdsBySportAndSubgroupingQuery } from "@redshirt-sports/sanity/queries";

/**
 * Sanity ids of the schools a ballot for this poll may rank: the same set the
 * vote form lists. The form is not a boundary, so the API checks against this.
 */
export async function getBallotEligibleSanityIds(
  sport: SportParam,
  pollSlug: string,
): Promise<Set<string>> {
  const { data: ids } = await cachedSanityRemote({
    query: ballotSchoolIdsBySportAndSubgroupingQuery,
    params: { sport, subgrouping: pollSlug },
  });
  return new Set(ids ?? []);
}
