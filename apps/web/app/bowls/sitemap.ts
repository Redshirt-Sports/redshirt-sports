import { bowlPaths } from "@redshirt-sports/db/bowl-projections";
import type { MetadataRoute } from "next";
import { connection } from "next/server";

import {
  bowlEditionPath,
  getBowlAuthors,
  getCachedAllPublishedBowls,
} from "@/features/bowls/bowls-queries";
import { getBaseUrl } from "@/lib/get-base-url";

type Entry = MetadataRoute.Sitemap[number];

/**
 * Bowl pages, built only from published projections: the latest page, every
 * season, and every writer's weekly projection. Empty until the first
 * projection publishes.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built per request from the tagged cache. Left static, the sitemap is the
  // one built at deploy and misses everything published since.
  await connection();
  const base = getBaseUrl().replace(/\/$/, "");
  const entries = new Map<string, Entry>();
  // A landing or season page shows several projections; it changed when any did.
  const add = (path: string, date: Date | undefined, priority: number) => {
    const existing = entries.get(path);
    if (!existing) {
      entries.set(path, {
        url: `${base}${path}`,
        ...(date ? { lastModified: date } : {}),
        priority,
      });
    } else if (
      date &&
      date > ((existing.lastModified as Date | undefined) ?? 0)
    ) {
      existing.lastModified = date;
    }
  };

  const projections = await getCachedAllPublishedBowls();
  const authors = await getBowlAuthors(
    projections.map((row) => row.authorSanityId),
  );
  // The newest season's page names the landing page as canonical; list only
  // the landing page for it.
  const newestSeason = new Map<string, number>();
  for (const row of projections) {
    newestSeason.set(
      row.sportSlug,
      Math.max(newestSeason.get(row.sportSlug) ?? 0, row.year),
    );
  }

  for (const row of projections) {
    const paths = bowlPaths(row.sportSlug, row.year);
    const date = row.updatedAt ?? row.publishedAt ?? undefined;
    add(paths.landing, date, 0.8);
    if (row.year !== newestSeason.get(row.sportSlug)) {
      add(paths.season, date, 0.7);
    }
    if (row.kind === "projection") {
      const author = row.authorSanityId
        ? (authors.get(row.authorSanityId) ?? null)
        : null;
      // A projection whose writer has no author page has no page of its own.
      if (author) add(bowlEditionPath({ ...row, author }), date, 0.6);
    }
  }

  return [...entries.values()].sort(
    (a, b) => Number(b.priority) - Number(a.priority),
  );
}
