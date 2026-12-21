import { bowlInvalidationTags } from "@redshirt-sports/db/bowl-projections/cache-tags";

import { env } from "@/env";
import { resolvePublicSiteUrl } from "@/lib/site";

/**
 * Expire the public bowl pages (and article embeds) for a season, or for one
 * projection in it. Same `/api/revalidate-tags` path as brackets. Soft-skips
 * when CACHE_REVALIDATE_SECRET is unset.
 */
export async function revalidateWebBowlsCache(
  input: Parameters<typeof bowlInvalidationTags>[0],
) {
  const secret = env.CACHE_REVALIDATE_SECRET;
  if (!secret) {
    console.warn(
      "CACHE_REVALIDATE_SECRET unset; skipping web bowl cache revalidation",
    );
    return;
  }
  const baseUrl = resolvePublicSiteUrl(env.NEXT_PUBLIC_SITE_URL);
  try {
    const res = await fetch(`${baseUrl}/api/revalidate-tags`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret,
        cacheTags: bowlInvalidationTags(input),
      }),
    });
    if (!res.ok) {
      console.error(
        `Web bowl cache revalidation failed (${res.status})`,
        await res.text(),
      );
    }
  } catch (error) {
    console.error("Web bowl cache revalidation request failed", error);
  }
}
