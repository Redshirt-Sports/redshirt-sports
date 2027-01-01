import "server-only";

import { getLivePoints } from "@redshirt-sports/db/fantasy";
import { fantasyLiveTag } from "@redshirt-sports/db/fantasy/cache-tags";
import { cacheLife, cacheTag } from "next/cache";

export type LivePoints = {
  /** When this copy was read from the database. */
  at: string;
  /** Athlete id → points this week. */
  points: Record<string, number>;
};

/**
 * One shared copy of a week's points per scoring preset. The live-scoring
 * cron expires it when points change; between changes it still refreshes
 * every minute, so a missed expiry can't leave it stale for long.
 */
export async function cachedLivePoints(
  fantasyWeekId: string,
  preset: string,
): Promise<LivePoints> {
  "use cache";
  cacheTag(fantasyLiveTag(fantasyWeekId));
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  return {
    at: new Date().toISOString(),
    points: await getLivePoints({ fantasyWeekId, preset }),
  };
}
