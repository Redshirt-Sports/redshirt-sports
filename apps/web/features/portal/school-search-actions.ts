"use server";

import { headers } from "next/headers";

import { portalIsPublic } from "@/features/portal/portal-queries";
import {
  type CollegeOption,
  getCachedCollegeOptions,
  getCachedHighSchoolOptions,
  type HighSchoolOption,
  normalizeSchoolQuery,
} from "@/features/portal/school-search-queries";
import { portalSchoolSearchRatelimit } from "@/server/ratelimit";

// Read-only searches for the "report a move" form's school pickers. They
// return only what the picker shows; picking a school sends its id, and the
// submit action looks the name up again.

async function allowed() {
  if (!portalIsPublic()) return false;
  const ip =
    (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return portalSchoolSearchRatelimit
    .limit(`ip:${ip}`)
    .then((result) => result.success)
    .catch(() => true);
}

/** The search as a cache key, or null when it's too short to run. */
function searchable(query: unknown) {
  if (typeof query !== "string") return null;
  const needle = normalizeSchoolQuery(query);
  return needle.length >= 2 ? needle : null;
}

export async function searchColleges(query: unknown): Promise<CollegeOption[]> {
  const needle = searchable(query);
  if (!needle || !(await allowed())) return [];
  return getCachedCollegeOptions(needle);
}

export async function searchHighSchoolList(
  query: unknown,
): Promise<HighSchoolOption[]> {
  const needle = searchable(query);
  if (!needle || !(await allowed())) return [];
  return getCachedHighSchoolOptions(needle);
}
