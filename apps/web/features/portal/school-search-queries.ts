import "server-only";

import {
  searchHighSchools,
  searchPortalSchools,
} from "@redshirt-sports/db/queries";
import { urlFor } from "@redshirt-sports/sanity/client";
import { cacheLife } from "next/cache";

// The "report a move" form's school pickers, cached. The school lists change
// a few times a season, and the same few letters ("mon", "texas") get typed
// over and over, so most searches never reach Postgres. Shared across
// instances ("use cache: remote"), so a burst of visitors on fresh instances
// doesn't open a connection each.
//
// A day old at most: a school an editor just added shows up by tomorrow. The
// submit action looks every picked id up again, so a stale list can't send a
// wrong name.

const MAX_QUERY = 60;

export interface CollegeOption {
  id: string;
  name: string;
  shortName: string | null;
  logoUrl: string | null;
}

export interface HighSchoolOption {
  id: number;
  name: string;
  city: string | null;
  state: string | null;
}

/**
 * One cache entry per search, whatever the casing or spacing: "Mon", "mon "
 * and "MON" all match the same schools (the queries use `ilike`).
 */
export function normalizeSchoolQuery(query: string) {
  return query
    .slice(0, MAX_QUERY)
    .replaceAll("%", "")
    .replaceAll("_", "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** A small square logo for a school's Sanity image, or null. */
function logoUrl(image: unknown) {
  const ref = (image as { asset?: { _ref?: unknown } } | null)?.asset?._ref;
  if (typeof ref !== "string") return null;
  try {
    return urlFor(image as Parameters<typeof urlFor>[0])
      .width(40)
      .height(40)
      .fit("max")
      .url();
  } catch {
    return null;
  }
}

export async function getCachedCollegeOptions(
  query: string,
): Promise<CollegeOption[]> {
  "use cache: remote";
  cacheLife("days");
  const schools = await searchPortalSchools(query, 8);
  return schools
    .filter((school) => school.name || school.shortName)
    .map((school) => ({
      id: school.id,
      name: (school.name ?? school.shortName)!,
      shortName: school.shortName,
      logoUrl: logoUrl(school.image),
    }));
}

export async function getCachedHighSchoolOptions(
  query: string,
): Promise<HighSchoolOption[]> {
  "use cache: remote";
  cacheLife("days");
  const schools = await searchHighSchools(query, 8);
  // No player counts: those are for editors.
  return schools.map(({ id, name, city, state }) => ({
    id,
    name,
    city,
    state,
  }));
}
