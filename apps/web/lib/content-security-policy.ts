/**
 * Clerk's API host for this environment. The publishable key carries it, so
 * preview and production each allow their own instance.
 */
export function clerkFrontendApi(publishableKey: string | undefined) {
  const encoded = publishableKey?.replace(/^pk_(?:test|live)_/, "");
  if (!encoded) return undefined;
  const host = Buffer.from(encoded, "base64").toString().replace(/\$$/, "");
  return /^[a-z0-9.-]+$/i.test(host) ? `https://${host}` : undefined;
}

/** https://nextjs.org/docs/app/guides/content-security-policy */
export function contentSecurityPolicy({
  isDev,
  clerkOrigins,
  frameAncestors,
}: {
  isDev: boolean;
  clerkOrigins: string[];
  /** Sites that may frame ours: the Studio's Presentation tool. */
  frameAncestors: string[];
}) {
  const posthog = [
    "https://p.redshirtsports.com",
    "https://*.posthog.com",
    "https://*.i.posthog.com",
  ];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'", "https://vercel.live"],
    "script-src": [
      "'self'",
      // Prerendered pages can't carry a nonce, so inline scripts stay allowed.
      "'unsafe-inline'",
      // React's dev build evals to rebuild server stack traces.
      ...(isDev ? ["'unsafe-eval'"] : []),
      "https://vercel.live",
      "https://va.vercel-scripts.com",
      "https://challenges.cloudflare.com",
      ...clerkOrigins,
      ...posthog,
    ],
    "style-src": ["'self'", "'unsafe-inline'", ...posthog],
    // Team logos, X avatars and sponsor art come from many hosts.
    "img-src": ["*", "blob:", "data:"],
    "media-src": ["'self'", "https://video.twimg.com"],
    "connect-src": [
      "'self'",
      // Exporting a bracket or ballot reads its images and inlined fonts.
      "blob:",
      "data:",
      "https://cdn.sanity.io",
      "https://*.api.sanity.io",
      "wss://*.api.sanity.io",
      "https://*.apicdn.sanity.io",
      ...clerkOrigins,
      "https://clerk-telemetry.com",
      "https://*.clerk-telemetry.com",
      ...posthog,
      "https://*.sentry.io",
      "https://va.vercel-scripts.com",
      "https://vercel.live",
      "wss://*.pusher.com",
      ...(isDev ? ["ws:"] : []),
    ],
    "font-src": [
      "'self'",
      "data:",
      "https://fonts.gstatic.com",
      "https://vercel.live",
      "https://assets.vercel.com",
      ...posthog,
    ],
    "frame-src": [
      "'self'",
      "https://challenges.cloudflare.com",
      "https://vercel.live",
      "https://www.youtube-nocookie.com",
    ],
    "frame-ancestors": ["'self'", ...frameAncestors],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'", ...clerkOrigins],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}
