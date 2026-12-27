/**
 * The proxy's memory of which article slugs exist. Next's `"use cache"`
 * isn't applied inside `proxy.ts`, so this is a plain in-process cache in
 * front of one small Sanity query.
 *
 * - A slug that exists is remembered for five minutes. An article
 *   unpublished in that time still reaches the page, whose own check
 *   shows the not-found page (without the 404 status).
 * - A slug that doesn't exist is remembered for one minute, so a crawler
 *   retrying junk doesn't keep asking Sanity, while a newly published
 *   article is never hidden for long.
 * - Capped, oldest out first, so walking random paths can't grow it forever.
 */
export const FOUND_TTL_MS = 5 * 60 * 1000;
export const MISSING_TTL_MS = 60 * 1000;
export const SLUG_MAX_ENTRIES = 5000;

export function createArticleSlugCache(
  load: (slug: string) => Promise<boolean>,
  now: () => number = Date.now,
) {
  const entries = new Map<string, { exists: boolean; expires: number }>();
  return async function articleExists(slug: string): Promise<boolean> {
    const hit = entries.get(slug);
    if (hit && hit.expires > now()) return hit.exists;
    const exists = await load(slug);
    // Re-insert so the Map's order is oldest-written first.
    entries.delete(slug);
    entries.set(slug, {
      exists,
      expires: now() + (exists ? FOUND_TTL_MS : MISSING_TTL_MS),
    });
    if (entries.size > SLUG_MAX_ENTRIES) {
      entries.delete(entries.keys().next().value as string);
    }
    return exists;
  };
}
