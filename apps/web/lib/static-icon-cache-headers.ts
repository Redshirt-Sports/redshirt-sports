import type { Header } from "next/dist/lib/load-custom-routes";

/**
 * Next.js metadata icon routes (`app/favicon.ico`, `app/icon*.png`, etc.)
 * default to `Cache-Control: public, max-age=0`, which forces CDN and browser
 * revalidation on every request. Favicons are hit heavily by browsers and
 * preview crawlers (e.g. Edge MSN new tab) without a meaningful freshness
 * requirement, so we cache them for a week and allow stale reuse while
 * revalidating in the background after deploys.
 */
export const STATIC_ICON_CACHE_CONTROL =
  "public, max-age=604800, stale-while-revalidate=86400";

/** Paths for app/ metadata icons and `public/icons` PWA assets. */
const STATIC_ICON_SOURCES = [
  "/favicon.ico",
  "/apple-icon.png",
  "/apple-touch-icon.png",
  "/apple-touch-icon-precomposed.png",
  "/icon1.png",
  "/icon2.png",
  "/icons/:path*",
] as const;

export function staticIconCacheHeaders(): Header[] {
  return STATIC_ICON_SOURCES.map((source) => ({
    source,
    headers: [
      {
        key: "Cache-Control",
        value: STATIC_ICON_CACHE_CONTROL,
      },
    ],
  }));
}
