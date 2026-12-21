import { formatWeekSegment } from "@redshirt-sports/clients/espn";
import {
  type DynamicFetchOptions,
  PUBLISHED_FETCH_OPTIONS,
} from "@redshirt-sports/sanity/live";
import { notFound } from "next/navigation";

import { LiveAdSlot } from "@/components/live-ad-slot";
import { RankingsLatestPollContext } from "@/features/rankings/components/rankings-poll-context";
import { RankingsWeekChrome } from "@/features/rankings/components/rankings-week-chrome";
import { RankingsWeekPageBody } from "@/features/rankings/components/rankings-week-page-body";
import { pollLatestPath } from "@/features/rankings/poll-paths";
import { getCachedLatestPublishedPoll } from "@/features/rankings/rankings-queries";
import { loadRankingsWeekPageModel } from "@/features/rankings/read-model";

/**
 * Stable "current poll" URL for a sport's poll. Shows the latest published
 * week (preseason → weekly → final, then the next season's preseason) and
 * 404s until the poll's first week is published, so unlaunched polls are
 * never indexed. Week URLs remain the permanent archive.
 */
export async function requireLatestPoll(sport: string, division: string) {
  const latest = await getCachedLatestPublishedPoll({ sport, division });
  if (!latest) {
    notFound();
  }
  return latest;
}

export async function LatestPoll({
  sport,
  division,
  fetchOptions = PUBLISHED_FETCH_OPTIONS,
}: { sport: string; division: string } & {
  fetchOptions?: DynamicFetchOptions;
}) {
  const latest = await requireLatestPoll(sport, division);
  const year = String(latest.year);
  const weekSegment = formatWeekSegment(latest.week);
  const model = await loadRankingsWeekPageModel({
    sport,
    division,
    year,
    week: weekSegment,
    pagePath: pollLatestPath(sport, division),
  });

  // Same header as week pages (title, methodology, year/week pickers), with
  // the pickers set to the latest week since this URL has no year/week.
  return (
    <>
      <RankingsWeekChrome
        params={Promise.resolve({ sport, division, year, week: weekSegment })}
        pinSelection
      />
      <RankingsWeekPageBody
        model={model}
        adSlot={
          <LiveAdSlot
            placement="rankings-week-sidebar"
            sportSlugs={[sport]}
            fetchOptions={fetchOptions}
            className="hidden lg:block"
          />
        }
        context={
          <RankingsLatestPollContext
            sport={sport}
            division={division}
            year={year}
            weekSegment={weekSegment}
            titleWeek={model.titleWeek}
            publishedAt={latest.publishedAt}
          />
        }
      />
    </>
  );
}
