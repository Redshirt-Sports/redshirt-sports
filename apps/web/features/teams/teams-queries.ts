import "server-only";

import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import {
  queryTaggedSchoolIds,
  queryTeamDirectorySchoolsByIds,
} from "@redshirt-sports/sanity/queries";
import type { QueryTeamDirectorySchoolsByIdsResult } from "@redshirt-sports/sanity/types";

import { getCachedRankedSchoolSanityIds } from "@/features/rankings/rankings-queries";
import {
  mapTeamDirectorySchool,
  type TeamDirectorySchool,
} from "@/features/teams/team-directory";
import { sanityFetchPage } from "@/lib/sanity-fetch";

/**
 * Team directory inclusion (union):
 * 1. Sanity schools with at least one **published** post that tags the school (`teams[]`).
 * 2. Schools that appear in **any** published poll ranking row in Postgres (even with zero posts).
 */
export async function getCachedTeamDirectory({
  perspective,
  stega,
}: DynamicFetchOptions): Promise<TeamDirectorySchool[]> {
  const [{ data: taggedIds }, rankedIds] = await Promise.all([
    sanityFetchPage({
      query: queryTaggedSchoolIds,
      params: {},
      perspective,
      stega: false,
    }),
    getCachedRankedSchoolSanityIds(),
  ]);

  const ids = [
    ...new Set([...((taggedIds ?? []) as Array<string | null>), ...rankedIds]),
  ].filter((id) => id !== null);
  const { data } = await sanityFetchPage({
    query: queryTeamDirectorySchoolsByIds,
    // Sorted, so the same schools share one cache entry.
    params: { ids: ids.sort() },
    perspective,
    stega,
  });

  return ((data ?? []) as QueryTeamDirectorySchoolsByIdsResult)
    .map(mapTeamDirectorySchool)
    .filter((school) => school !== null)
    .sort((a, b) =>
      a.sortName.localeCompare(b.sortName, undefined, { sensitivity: "base" }),
    );
}
