import { SCORING_PRESETS } from "@redshirt-sports/fantasy/scoring";

import { cachedLivePoints } from "@/features/fantasy/fantasy-live-queries";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Every athlete's points for a fantasy week, for matchup pages to poll on
 * game days. Points aren't private, so this sits outside Clerk and the CDN
 * serves one copy to everyone: game-day traffic doesn't reach Postgres per
 * viewer.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ weekId: string; preset: string }> },
) {
  const { weekId, preset } = await params;
  if (!UUID.test(weekId) || !Object.hasOwn(SCORING_PRESETS, preset)) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  return Response.json(await cachedLivePoints(weekId, preset), {
    headers: {
      "Cache-Control": "public, s-maxage=30, stale-while-revalidate=30",
    },
  });
}
