import { formatWeekSegment, weekTitle } from "@redshirt-sports/clients/espn";
import {
  type DynamicFetchOptions,
  PUBLISHED_FETCH_OPTIONS,
} from "@redshirt-sports/sanity/live";

import { LiveAdSlot } from "@/components/live-ad-slot";
import {
  RankingsArchivedWeekNotice,
  RankingsLatestPollLink,
} from "@/features/rankings/components/rankings-poll-context";
import { RankingsWeekPageBody } from "@/features/rankings/components/rankings-week-page-body";
import { getCachedLatestPublishedPoll } from "@/features/rankings/rankings-queries";
import {
  loadRankingsWeekPageModel,
  pollDivisionLabel,
} from "@/features/rankings/read-model";

export async function RankingsWeekPage({
  division,
  year,
  week,
  sport,
  fetchOptions = PUBLISHED_FETCH_OPTIONS,
}: {
  sport: string;
  division: string;
  year: string;
  week: string;
} & { fetchOptions?: DynamicFetchOptions }) {
  const [model, latest] = await Promise.all([
    loadRankingsWeekPageModel({ sport, division, year, week }),
    getCachedLatestPublishedPoll({ sport, division }),
  ]);
  const divisionName = pollDivisionLabel(division);
  const isArchivedWeek =
    latest !== null &&
    (String(latest.year) !== year ||
      formatWeekSegment(latest.week) !== model.weekSegment);

  return (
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
        isArchivedWeek && latest ? (
          <RankingsArchivedWeekNotice
            sport={sport}
            division={division}
            divisionName={divisionName}
            viewingLabel={`${year} ${model.titleWeek}`}
            latestLabel={`${latest.year} ${weekTitle(latest.week)}`}
          />
        ) : (
          <RankingsLatestPollLink
            sport={sport}
            division={division}
            divisionName={divisionName}
          />
        )
      }
    />
  );
}
