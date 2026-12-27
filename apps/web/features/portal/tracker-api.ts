// The JSON behind the trackers: the transfer portal's and recruiting's.

import { NextResponse } from "next/server";

import {
  filtersFromSearch,
  type TrackerKind,
} from "@/features/portal/components/wire-format";
import {
  getCachedPortalWireSchools,
  getPortalWirePage,
  isPortalSport,
  parseCycleYear,
  portalIsPublic,
  recruitingIsPublic,
} from "@/features/portal/portal-queries";
import { clientIp } from "@/features/rankings/rankings-api-route";
import { portalApiRatelimit } from "@/server/ratelimit";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
} as const;

/**
 * Short at the edge so a push shows up within a minute. Each filtered URL is
 * its own edge entry; behind a miss is the shared remote cache (a search
 * goes to Postgres).
 */
const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=60, stale-while-revalidate=86400",
} as const;

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: CORS_HEADERS });
}

export async function trackerOptions() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

type TrackerParams = { params: Promise<{ sport: string; year: string }> };

/**
 * Checks shared by a tracker's routes: the tracker is public, the sport and
 * year are real, and this IP is under the limit. A response to send back, or
 * the sport and year.
 */
async function trackerRequest(
  kind: TrackerKind,
  request: Request,
  { params }: TrackerParams,
): Promise<NextResponse | { sport: string; year: number }> {
  if (!portalIsPublic()) return jsonError("Not found", 404);
  if (kind === "high_school" && !recruitingIsPublic()) {
    return jsonError("Not found", 404);
  }
  const { sport, year: yearParam } = await params;
  const year = parseCycleYear(yearParam);
  if (!isPortalSport(sport) || year === null) {
    return jsonError("Not found", 404);
  }

  // Fail open: the tracker's own filters depend on these routes, and the
  // data behind them is cached, so an unreachable limiter shouldn't take
  // them down.
  const allowed = await portalApiRatelimit
    .limit(`portal-api:${clientIp(request)}`)
    .then((result) => result.success)
    .catch((error: unknown) => {
      console.warn("Tracker API rate limiter unavailable:", error);
      return true;
    });
  if (!allowed) {
    return jsonError("Too many requests. Please try again shortly.", 429);
  }
  return { sport, year };
}

/**
 * The GET handler for one tracker's JSON: one sport, one cycle, one page of
 * players, filtered and sorted by the same query keys as the tracker's URL
 * (`status`, `q`, `division`, `school`, `pos`, `class`, `grad`, `sort`,
 * `page`). The tracker page fetches it whenever its filters change.
 * Recruiting answers only once recruiting is public.
 */
export function trackerGet(kind: TrackerKind) {
  return async function GET(request: Request, context: TrackerParams) {
    const checked = await trackerRequest(kind, request, context);
    if (checked instanceof NextResponse) return checked;
    try {
      const query = filtersFromSearch(new URL(request.url).searchParams);
      const page = await getPortalWirePage(
        checked.sport,
        checked.year,
        kind,
        query,
      );
      if (!page) return jsonError("Not found", 404);
      return NextResponse.json(page, {
        headers: { ...CORS_HEADERS, ...CACHE_HEADERS },
      });
    } catch (error) {
      console.error(`Tracker API error (${kind}):`, error);
      return jsonError("Internal server error", 500);
    }
  };
}

/** The GET handler for a tracker's school list: the school filter's choices. */
export function trackerSchoolsGet(kind: TrackerKind) {
  return async function GET(request: Request, context: TrackerParams) {
    const checked = await trackerRequest(kind, request, context);
    if (checked instanceof NextResponse) return checked;
    try {
      const schools = await getCachedPortalWireSchools(
        checked.sport,
        checked.year,
        kind,
      );
      return NextResponse.json(
        { v: 1, schools },
        { headers: { ...CORS_HEADERS, ...CACHE_HEADERS } },
      );
    } catch (error) {
      console.error(`Tracker schools API error (${kind}):`, error);
      return jsonError("Internal server error", 500);
    }
  };
}
