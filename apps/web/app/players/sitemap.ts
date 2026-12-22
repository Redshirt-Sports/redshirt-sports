import { playerPath } from "@redshirt-sports/db/portal";
import type { MetadataRoute } from "next";
import { connection } from "next/server";

import {
  getCachedIndexablePlayers,
  portalIsPublic,
  recruitingIsPublic,
} from "@/features/portal/portal-queries";
import { getBaseUrl } from "@/lib/get-base-url";

/**
 * Every published player, committed or not, except those merged away.
 * Empty while the portal is hidden. One file holds 50,000 URLs; split with
 * `generateSitemaps` before the index gets near that.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built per request from the tagged cache. Regenerated as a static file, it
  // fails on `Date.now()` and keeps serving the last good copy.
  await connection();
  if (!portalIsPublic()) return [];
  const base = getBaseUrl().replace(/\/$/, "");
  const players = (await getCachedIndexablePlayers()).filter(
    // High school recruits join the sitemap when recruiting goes public.
    (player) => player.hasTransfer || recruitingIsPublic(),
  );
  return players.map((player) => ({
    url: `${base}${playerPath(player)}`,
    lastModified: player.publishedAt,
    changeFrequency: "weekly",
    priority: 0.6,
  }));
}
