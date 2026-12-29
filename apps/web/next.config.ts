import { config, withAnalyzer } from "@redshirt-sports/next-config";
import { withSentry } from "@redshirt-sports/observability/next-config";
import {
  apiVersion,
  dataset,
  projectId,
  studioUrl,
} from "@redshirt-sports/sanity/api";
import { createClient } from "@sanity/client";
import { withBotId } from "botid/next/config";
import type { NextConfig } from "next";
import type { Header } from "next/dist/lib/load-custom-routes";
import { sanity } from "next-sanity/live/cache-life";

import { env } from "@/env";
import { type CmsRedirectRow, toCmsRedirects } from "@/lib/cms-redirects";
import {
  clerkFrontendApi,
  contentSecurityPolicy,
} from "@/lib/content-security-policy";
import { staticIconCacheHeaders } from "@/lib/static-icon-cache-headers";

const client = createClient({
  dataset,
  projectId,
  useCdn: process.env.NODE_ENV === "production",
  apiVersion,
});

const clerkDomain = env.NEXT_PUBLIC_CLERK_DOMAIN;
const clerkOrigin = clerkDomain
  ? clerkDomain.startsWith("http")
    ? clerkDomain
    : `https://${clerkDomain}`
  : undefined;
const clerkHost = clerkDomain
  ? clerkDomain.replace(/^https?:\/\//, "").replace(/\/$/, "")
  : undefined;

const clerkApi = clerkFrontendApi(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

const securityHeaders = [
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy({
      isDev: process.env.NODE_ENV === "development",
      clerkOrigins: [clerkApi, clerkOrigin].filter((origin) => origin != null),
      frameAncestors: [
        "http://localhost:3333",
        ...(studioUrl ? [studioUrl] : []),
      ],
    }),
  },
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Referrer-Policy
  {
    key: "Referrer-Policy",
    value: "origin-when-cross-origin",
  },
  // Framing is controlled via CSP frame-ancestors (allows Sanity Presentation iframe).
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Content-Type-Options
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-DNS-Prefetch-Control
  {
    key: "X-DNS-Prefetch-Control",
    value: "on",
  },
  // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Strict-Transport-Security
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains; preload",
  },
];

let nextConfig: NextConfig = {
  ...config,
  // Lets a phone on the same Wi-Fi run the dev site at this machine's IP.
  // Without it Next blocks the dev socket and the page never hydrates.
  // `next dev` only; builds ignore it.
  allowedDevOrigins: ["192.168.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  cacheLife: { default: sanity },
  experimental: {
    ...config.experimental,
    // Compiled into the build. Set only for the local instant-navigation rig.
    exposeTestingApiInProductionBuild: process.env.EXPOSE_TESTING_API === "1",
  },
  async headers() {
    const headers: Header[] = [
      {
        // Apply these headers to all routes in your application.
        source: "/:path*",
        headers: [
          {
            key: "x-robots-tag",
            value: "all",
          },
        ],
      },
      {
        // Apply these headers to all routes in your application.
        source: "/:path*",
        headers: securityHeaders,
      },
    ];

    if (clerkHost) {
      headers.splice(1, 0, {
        // Exclude the Clerk custom domain from robots when it shares this app
        source: "/:path*",
        headers: [
          {
            key: "x-robots-tag",
            value: "noindex, nofollow",
          },
        ],
        has: [
          {
            type: "host",
            value: clerkHost,
          },
        ],
      });
    }

    // After security headers so Cache-Control wins on icon paths.
    headers.push(...staticIconCacheHeaders());

    return headers;
  },
  async redirects() {
    const query =
      '*[_type == "redirect" && !(_id in path("drafts.**")) && defined(source.current) && defined(destination.current)]{source,destination,permanent}';
    const cmsRedirects = toCmsRedirects(
      await client.fetch<CmsRedirectRow[]>(query),
    );

    return [
      {
        source: "/authors/:slug",
        destination: "/people/:slug",
        permanent: true,
      },
      {
        // The rankings sitemap moved from under [sport] to one site-wide file.
        source: "/college/:sport/rankings/sitemap/0.xml",
        destination: "/rankings/sitemap.xml",
        permanent: true,
      },
      {
        // Ratings team sheets were in the ratings sitemap; the team page's
        // ratings card replaced them.
        source: "/college/:sport/ratings/:pool/teams/:slug",
        destination: "/college/teams/:slug",
        permanent: true,
      },
      {
        // Each week's team sheets page is gone; its links were shared publicly.
        source: "/college/:sport/ratings/:pool/:year/:week/team-sheets",
        destination: "/college/:sport/ratings/:pool/:year/:week",
        permanent: true,
      },
      ...cmsRedirects,
    ];
  },
  async rewrites() {
    return [
      // iOS, iMessage previews, and crawlers request these at the root
      // regardless of the <link rel="apple-touch-icon"> tag; serve app/apple-icon.png.
      { source: "/apple-touch-icon.png", destination: "/apple-icon.png" },
      {
        source: "/apple-touch-icon-precomposed.png",
        destination: "/apple-icon.png",
      },
    ];
  },
};

// Routes BotID's challenge through this domain, so ad blockers don't break it.
nextConfig = withBotId(nextConfig);

if (env.VERCEL) {
  nextConfig = withSentry(nextConfig);
}

if (env.ANALYZE === "true") {
  nextConfig = withAnalyzer(nextConfig);
}

export default nextConfig;
