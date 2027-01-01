import { authMiddleware } from "@redshirt-sports/auth/proxy";
import { parsePlayerSlugId, playerPath } from "@redshirt-sports/db/portal";
import {
  getPollBySportSlugAndPollSlug,
  getPublishedPlayerAddress,
} from "@redshirt-sports/db/queries";
import { client } from "@redshirt-sports/sanity/client";
import {
  queryAuthorPageExists,
  queryDocumentSlugExists,
  queryNewsArchiveExists,
  queryPostSlugExists,
} from "@redshirt-sports/sanity/queries";
import {
  type NextFetchEvent,
  type NextRequest,
  NextResponse,
} from "next/server";

import { createArticleSlugCache } from "@/features/articles/article-slug-cache";
import {
  createPlayerAddressCache,
  type PlayerAddress,
} from "@/features/portal/player-address-cache";
import { portalIsPublic } from "@/features/portal/portal-queries";
import { findSport } from "@/features/rankings/vote-ballot";
import { perPage } from "@/lib/constants";
import redis from "@/utils/redis";
import { validatePageIndex } from "@/utils/validate-page-index";

function isOnboardingRoute(req: NextRequest) {
  const { pathname } = req.nextUrl;
  return pathname === "/onboarding" || pathname.startsWith("/onboarding/");
}

function isVotingRoute(req: NextRequest) {
  const { pathname } = req.nextUrl;
  return (
    pathname === "/vote" ||
    pathname.startsWith("/vote/") ||
    pathname.startsWith("/api/vote/")
  );
}

function isProtectedRoute(req: NextRequest) {
  const { pathname } = req.nextUrl;
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/vote") ||
    pathname === "/fantasy" ||
    pathname.startsWith("/fantasy/")
  );
}

type AuthFn = {
  (): Promise<{
    userId: string | null;
    sessionClaims?: { metadata?: { onboardingComplete?: boolean } } | null;
  }>;
  protect: () => Promise<unknown>;
};

/** Inner middleware logic — exported for Vitest without Clerk wrapper. */
export async function handleAuthProxy(auth: AuthFn, req: NextRequest) {
  const { userId, sessionClaims } = await auth();

  if (isProtectedRoute(req)) {
    await auth.protect();
  }

  // Convenience redirect only — vote/API pages still enforce auth + poll access.
  if (userId && isOnboardingRoute(req)) {
    return NextResponse.next();
  }

  // Onboarding asks for the organization shown beside a voter's ballots, so
  // only voting needs it. Fantasy players, bracket entrants and readers who
  // sign in for anything else never see it.
  if (
    userId &&
    isVotingRoute(req) &&
    !sessionClaims?.metadata?.onboardingComplete
  ) {
    const onboardingUrl = new URL("/onboarding", req.url);
    onboardingUrl.searchParams.set("redirect_url", req.url);
    return NextResponse.redirect(onboardingUrl);
  }
}

const PLAYERS_PREFIX = "/players/";
/** Pages under a player's profile that the proxy checks like the profile. */
const PLAYER_SUBPAGES = new Set(["schools", "visits", "film"]);

const SHARED_ADDRESS_TTL_SECONDS = 5 * 60;

/**
 * A new server instance has an empty in-process cache and no database
 * connection yet, which made the first lookup slow. Redis answers those; if
 * it's down, the database does.
 */
async function loadPlayerAddress(
  playerId: number,
): Promise<PlayerAddress | null> {
  const key = `player-address:${playerId}`;
  const shared = await redis
    .get<{ address: PlayerAddress | null }>(key)
    .catch(() => null);
  if (shared) return shared.address;
  const address = await getPublishedPlayerAddress(playerId);
  await redis
    .set(key, { address }, { ex: SHARED_ADDRESS_TTL_SECONDS })
    .catch(() => null);
  return address;
}

const playerAddress = createPlayerAddressCache(loadPlayerAddress);

/**
 * The app's own not-found page, with a real 404 status. It has to be
 * `/_not-found`: rewriting to any other page drops the status and answers 200.
 */
function notFoundResponse(req: NextRequest) {
  return NextResponse.rewrite(new URL("/_not-found", req.url), {
    status: 404,
  });
}

/**
 * `/players/<slug>-<id>`: real status codes before the page streams. An
 * unknown or malformed id is a 404 (malformed ones never reach the
 * database); a stale slug or a merged player is a 301 to the one
 * address. The page keeps its own checks as a fallback, so if the lookup
 * fails the request passes through rather than erroring.
 */
export async function handlePlayerProxy(req: NextRequest) {
  // While the portal is hidden the page is a static 404 already.
  if (!portalIsPublic()) return NextResponse.next();
  const path = req.nextUrl.pathname.slice(PLAYERS_PREFIX.length);
  // The profile and its schools and visits pages; the sitemap and anything
  // else route normally.
  const [segment, subpage, ...rest] = path.split("/");
  if (
    !segment ||
    segment === "sitemap.xml" ||
    rest.length > 0 ||
    (subpage !== undefined && !PLAYER_SUBPAGES.has(subpage))
  ) {
    return NextResponse.next();
  }
  const parsed = parsePlayerSlugId(segment);
  if (!parsed) return notFoundResponse(req);

  let address: PlayerAddress | null;
  try {
    address = await playerAddress(parsed.id);
  } catch (error) {
    console.warn("Player proxy lookup failed; passing through", error);
    return NextResponse.next();
  }
  if (!address) return notFoundResponse(req);
  if (address.id !== parsed.id || address.slug !== parsed.slug) {
    const url = req.nextUrl.clone();
    url.pathname = subpage
      ? `${playerPath(address)}/${subpage}`
      : playerPath(address);
    return NextResponse.redirect(url, 301);
  }
  return NextResponse.next();
}

/**
 * Top-level paths that are routes of their own, not articles. A test
 * checks this against `app/`, so a new top-level route can't be 404'd.
 */
export const TOP_LEVEL_ROUTES = new Set([
  "about",
  "admin",
  "api",
  "bowls",
  "college",
  "contact",
  "fantasy",
  "legal",
  "onboarding",
  "people",
  "players",
  "playoffs",
  "rankings",
  "ratings",
  "search",
  "sign-in",
  "sign-up",
  "transfer-portal",
  "vote",
]);

/** Auth's own top-level paths; they go to Clerk, not the article check. */
const AUTH_TOP_LEVEL = new Set(["admin", "fantasy", "onboarding", "vote"]);

/** The one segment of `/<slug>`, or null for any other path. */
function topLevelSegment(pathname: string): string | null {
  const match = /^\/([^/]+)\/?$/.exec(pathname);
  return match?.[1] ?? null;
}

const articleExists = createArticleSlugCache((slug) =>
  client
    .withConfig({ useCdn: true, stega: false })
    .fetch(queryPostSlugExists, { slug }),
);

/**
 * `/<slug>`: an article that doesn't exist is a real 404. With Cache
 * Components the page's own `notFound()` comes after the shell has
 * streamed, so it can only answer 200 with a noindex tag.
 *
 * Passes through: other top-level routes, files (anything with a dot),
 * Next's own paths, draft mode (Studio previews unpublished drafts), and
 * a failed lookup, where the page's own check is the fallback.
 */
export async function handleArticleProxy(req: NextRequest) {
  const segment = topLevelSegment(req.nextUrl.pathname);
  if (
    !segment ||
    TOP_LEVEL_ROUTES.has(segment) ||
    segment.includes(".") ||
    segment.startsWith("_") ||
    req.cookies.has("__prerender_bypass")
  ) {
    return NextResponse.next();
  }

  let slug: string;
  try {
    slug = decodeURIComponent(segment);
  } catch {
    // Malformed percent-encoding can't be any article's slug. A plain 404:
    // Next can't decode this URL to render even the not-found page.
    return new NextResponse("Not Found", { status: 404 });
  }

  let exists: boolean;
  try {
    exists = await articleExists(slug);
  } catch (error) {
    console.warn("Article proxy lookup failed; passing through", error);
    return NextResponse.next();
  }
  return exists ? NextResponse.next() : notFoundResponse(req);
}

/** `/people/<slug>`, `/legal/<slug>` and `/college/teams/<slug>` by type. */
const DOCUMENT_SECTIONS: Record<string, string> = {
  people: "author",
  legal: "legal",
  teams: "school",
};

const sanityLookup = client.withConfig({ useCdn: true, stega: false });

/** Whether the page at `pathname` can exist. Paths it doesn't know pass. */
async function findSectionPath(pathname: string): Promise<boolean> {
  const [section = "", first = "", area = "", segment = "", conference = ""] =
    pathname.slice(1).split("/");
  const documentExists = (type: string | undefined, slug: string) =>
    sanityLookup.fetch<boolean>(queryDocumentSlugExists, { type, slug });

  if (section !== "college") {
    return documentExists(DOCUMENT_SECTIONS[section], first);
  }

  if (first === "teams") {
    return documentExists(DOCUMENT_SECTIONS.teams, area);
  }
  if (area === "news") {
    return sanityLookup.fetch<boolean>(queryNewsArchiveExists, {
      sport: first,
      division: segment,
      conference,
    });
  }
  // Every other section (rankings, ratings, bowls…) is only for these sports.
  const sport = findSport(first);
  if (!sport) return false;
  if (area === "rankings" && segment) {
    return Boolean(
      await getPollBySportSlugAndPollSlug({
        sportSlug: sport,
        pollSlug: segment,
      }),
    );
  }
  return true;
}

const sectionPathExists = createArticleSlugCache(findSectionPath);

/** Whether `/people/<slug>?page=<n>`, given as `<slug>/<n>`, has articles. */
const authorPageExists = createArticleSlugCache((key) => {
  const [slug, page] = key.split("/");
  return sanityLookup.fetch<boolean>(queryAuthorPageExists, {
    slug,
    from: (Number(page) - 1) * perPage,
  });
});

/**
 * Teams, people, legal pages and the sport sections: a page for something
 * that doesn't exist is a real 404, for the same reason as articles. It
 * checks that the team, person, sport, division or poll exists, and that an
 * author has that many pages. Whether a week was published, or a news archive
 * goes that far, is still the page's own check.
 */
export async function handleSectionProxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.includes(".") || req.cookies.has("__prerender_bypass")) {
    return NextResponse.next();
  }

  let path: string;
  try {
    path = decodeURIComponent(pathname.replace(/\/$/, ""));
  } catch {
    return new NextResponse("Not Found", { status: 404 });
  }

  let exists: boolean;
  try {
    const page = validatePageIndex(
      req.nextUrl.searchParams.get("page") ?? undefined,
    );
    exists =
      path.startsWith("/people/") && page > 1
        ? await authorPageExists(`${path.slice("/people/".length)}/${page}`)
        : await sectionPathExists(path);
  } catch (error) {
    console.warn("Section proxy lookup failed; passing through", error);
    return NextResponse.next();
  }
  return exists ? NextResponse.next() : notFoundResponse(req);
}

/** `/people/x`, `/legal/x`, `/college/teams/x` and `/college/<sport>/…`. */
const SECTION_PATH = /^\/(?:people|legal)\/[^/]+\/?$|^\/college\/[^/]+\/[^/]+/;

const authProxy = authMiddleware(handleAuthProxy);

/**
 * Player, section and article URLs skip Clerk entirely; everything else
 * matched is auth.
 */
export default function proxy(req: NextRequest, event: NextFetchEvent) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith(PLAYERS_PREFIX)) {
    return handlePlayerProxy(req);
  }
  if (SECTION_PATH.test(pathname)) {
    return handleSectionProxy(req);
  }
  const segment = topLevelSegment(pathname);
  if (segment && !AUTH_TOP_LEVEL.has(segment)) {
    return handleArticleProxy(req);
  }
  return authProxy(req, event);
}

export const config = {
  matcher: [
    "/:slug",
    "/players/:slugId",
    "/players/:slugId/:subpage",
    "/people/:slug",
    "/legal/:slug",
    "/college/:sport/:path+",
    "/admin/:path*",
    "/vote/:path*",
    "/onboarding/:path*",
    "/fantasy",
    "/fantasy/:path*",
    "/api/fantasy/:path*",
    "/api/vote/:path*",
  ],
};
