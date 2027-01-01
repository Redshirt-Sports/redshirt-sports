import { runLiveScoring } from "@redshirt-sports/db/fantasy";
import { fantasyLiveTag } from "@redshirt-sports/db/fantasy/cache-tags";
import * as Sentry from "@sentry/nextjs";
import { revalidateTag } from "next/cache";

import { safeCompare } from "@/lib/safe-compare";

export const maxDuration = 60;

/**
 * Vercel Schedule, every minute Thursday through Monday, August to November.
 * Outside a game window a run is one indexed query. During one it stores
 * ESPN's scoreboard, reads the box score of every FCS game in progress or
 * just finished, rescores the athletes whose lines changed, and expires
 * those weeks' shared live-points files.
 */
export async function GET(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error(
      "CRON_SECRET is not set; refusing to run the live scoring cron.",
    );
    return Response.json({ error: "Unexpected error" }, { status: 500 });
  }
  if (!safeCompare(header, `Bearer ${secret}`)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runLiveScoring({ now: new Date() });
    for (const weekId of result.fantasyWeekIds) {
      revalidateTag(fantasyLiveTag(weekId), "max");
    }
    if (result.failures.length > 0) {
      Sentry.captureMessage(
        `Live scoring: ${result.failures.length} feed(s) failed`,
        { level: "warning", extra: { failures: result.failures } },
      );
    }
    return Response.json(result);
  } catch (error) {
    Sentry.captureException(error, { tags: { cron: "fantasy-live" } });
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
