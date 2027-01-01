import {
  advanceDueDrafts,
  finalizeWeeks,
  processWaivers,
  pullStatCorrections,
  snapshotLineups,
  syncFantasySchedule,
} from "@redshirt-sports/db/fantasy";
import * as Sentry from "@sentry/nextjs";

import { safeCompare } from "@/lib/safe-compare";

export const maxDuration = 60;

/**
 * Vercel Schedule, hourly from July through January: fantasy's clockwork.
 *
 * In order: load the rest of the schedule (once a day, 4 a.m. Eastern),
 * re-read box scores for stat corrections (Sunday and Tuesday, 6 a.m.
 * Eastern), write this week's lineups for teams that didn't save one, score
 * weeks whose corrections are in (seeding and playing out the playoffs),
 * settle waiver claims that have cleared, and finish drafts nobody is
 * watching. Each step is safe to repeat, so a failed run is made up next hour.
 */
export async function GET(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("CRON_SECRET is not set; refusing to run the fantasy cron.");
    return Response.json({ error: "Unexpected error" }, { status: 500 });
  }
  if (!safeCompare(header, `Bearer ${secret}`)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const steps = {
    schedule: () => syncFantasySchedule(now),
    corrections: () => pullStatCorrections(now),
    lineups: () => snapshotLineups(now),
    weeks: () => finalizeWeeks(now),
    waivers: () => processWaivers(now),
    drafts: () => advanceDueDrafts(now),
  };
  const results: Record<string, number | string> = {};
  let failed = false;
  for (const [name, step] of Object.entries(steps)) {
    try {
      results[name] = await step();
    } catch (error) {
      failed = true;
      Sentry.captureException(error, { tags: { cron: `fantasy-${name}` } });
      results[name] = error instanceof Error ? error.message : String(error);
    }
  }
  return Response.json(results, { status: failed ? 500 : 200 });
}
