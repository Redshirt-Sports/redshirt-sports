import { weekTitle } from "@redshirt-sports/clients/espn";
import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";

import {
  LatestPoll,
  requireLatestPoll,
} from "@/features/rankings/components/latest-poll-page";
import RankingsTabSkeleton from "@/features/rankings/components/rankings-tab-skeleton";
import { RankingsWeekChromeSkeleton } from "@/features/rankings/components/rankings-week-chrome-skeleton";
import { latestPollPageTitle } from "@/features/rankings/page-titles";
import { pollLatestPath } from "@/features/rankings/poll-paths";
import { pollDivisionLabel } from "@/features/rankings/read-model";
import { draftAwareParamsPage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";
import { sportNavLabel } from "@/lib/sport-nav";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sport: string; division: string }>;
}): Promise<Metadata> {
  const { sport, division } = await params;
  const { perspective } = await getDynamicFetchOptions();
  const latest = await requireLatestPoll(sport, division);
  const titleWeek = weekTitle(latest.week);
  const divisionName = pollDivisionLabel(division);
  const sportLabel = sportNavLabel(sport, sport);

  return getPageMetadata(
    {
      title: latestPollPageTitle({
        divisionName,
        sportLabel,
        year: latest.year,
        titleWeek,
      }),
      description: `The latest ${divisionName} ${sportLabel} Top 25 from Redshirt Sports: the ${latest.year} ${titleWeek} poll, with every voter's ballot.`,
      slug: pollLatestPath(sport, division),
    },
    perspective,
  );
}

export default function LatestPollPage({
  params,
}: {
  params: Promise<{ sport: string; division: string }>;
}) {
  return draftAwareParamsPage(
    params,
    <>
      <RankingsWeekChromeSkeleton />
      <RankingsTabSkeleton variant="poll" />
    </>,
    async (resolved, options) => (
      <LatestPoll {...resolved} fetchOptions={options} />
    ),
  );
}
