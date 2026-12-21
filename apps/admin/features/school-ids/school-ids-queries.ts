import "server-only";

import { unmappedSchools } from "@redshirt-sports/db/ratings";

import { teamCatalog } from "@/features/school-ids/team-catalog";
import { requireArea } from "@/lib/access";

// Admin reads that must show the latest save, so none is cached: pages
// stream them inside Suspense.

/** Schools with no team id, each with suggested teams, plus overall coverage. */
export async function getSchoolIdReview() {
  await requireArea("admin");
  return unmappedSchools(await teamCatalog());
}

export type SchoolIdReview = Awaited<ReturnType<typeof getSchoolIdReview>>;
