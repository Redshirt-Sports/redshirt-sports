import {
  PUBLISHED_FETCH_OPTIONS,
  sanityFetchMetadata,
} from "@redshirt-sports/sanity/live";
import {
  MIN_TEAM_PAGE_POSTS,
  schoolSlugsByIdsQuery,
  schoolSlugsForSitemapQuery,
} from "@redshirt-sports/sanity/queries";
import type {
  SchoolSlugsByIdsQueryResult,
  SchoolSlugsForSitemapQueryResult,
} from "@redshirt-sports/sanity/types";
import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { getCachedRankedSchoolSanityIds } from "@/features/rankings/rankings-queries";
import { getBaseUrl } from "@/lib/get-base-url";

const baseUrl = getBaseUrl();

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built per request from the tagged cache. Regenerated as a static file, it
  // fails on `Date.now()` and keeps serving the last good copy.
  await connection();
  const perspective = PUBLISHED_FETCH_OPTIONS.perspective;
  const [{ data: postQualified }, rankedSanityIds] = await Promise.all([
    sanityFetchMetadata({
      query: schoolSlugsForSitemapQuery,
      params: { minPosts: MIN_TEAM_PAGE_POSTS },
      perspective,
    }) as Promise<{ data: SchoolSlugsForSitemapQueryResult | null }>,
    getCachedRankedSchoolSanityIds(),
  ]);

  const rankedSlugs =
    rankedSanityIds.length > 0
      ? ((
          await sanityFetchMetadata({
            query: schoolSlugsByIdsQuery,
            params: { ids: rankedSanityIds },
            perspective,
          })
        ).data as SchoolSlugsByIdsQueryResult | null)
      : [];

  const bySlug = new Map<string, { slug: string; lastModified: string }>();
  for (const school of postQualified ?? []) {
    bySlug.set(school.slug, school);
  }
  for (const school of rankedSlugs ?? []) {
    const existing = bySlug.get(school.slug);
    if (
      !existing ||
      new Date(school.lastModified) > new Date(existing.lastModified)
    ) {
      bySlug.set(school.slug, school);
    }
  }

  return [
    {
      url: `${baseUrl}/college/teams`,
      changeFrequency: "weekly",
      priority: 0.6,
    },
    ...[...bySlug.values()].map((school) => ({
      url: `${baseUrl}/college/teams/${school.slug}`,
      lastModified: new Date(school.lastModified),
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
  ];
}
