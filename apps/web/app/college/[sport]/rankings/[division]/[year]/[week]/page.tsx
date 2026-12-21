import { weekTitle } from "@redshirt-sports/clients/espn";
import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";

import RankingsTabSkeleton from "@/features/rankings/components/rankings-tab-skeleton";
import { RankingsWeekPage } from "@/features/rankings/components/rankings-week-page";
import {
  pollDivisionLabel,
  requirePublishedPollWeek,
} from "@/features/rankings/read-model";
import { draftAwareParamsPage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";
import { sportNavLabel } from "@/lib/sport-nav";
export async function generateMetadata({
  params,
}: {
  params: Promise<{
    sport: string;
    division: string;
    year: string;
    week: string;
  }>;
}): Promise<Metadata> {
  const { division, year, week, sport } = await params;
  const { perspective } = await getDynamicFetchOptions();
  const { weekNumber } = await requirePublishedPollWeek({
    sport,
    division,
    year,
    week,
  });
  const titleWeek = weekTitle(weekNumber);
  const divisionName = pollDivisionLabel(division);
  const sportLabel = sportNavLabel(sport, sport);

  return getPageMetadata(
    {
      title: `${year} ${titleWeek} ${divisionName} ${sportLabel} Top 25 Rankings`,
      description: `Discover the ${year} ${titleWeek} ${divisionName} ${sportLabel} Top 25 rankings presented by Redshirt Sports. See how the voters ranked the top teams.`,
      slug: `/college/${sport}/rankings/${division}/${year}/${week}`,
    },
    perspective,
  );
}

export default function CollegeFootballRankingsPage({
  params,
}: {
  params: Promise<{
    sport: string;
    division: string;
    year: string;
    week: string;
  }>;
}) {
  return draftAwareParamsPage(
    params,
    <RankingsTabSkeleton variant="poll" />,
    async (resolved, options) => (
      <RankingsWeekPage {...resolved} fetchOptions={options} />
    ),
  );
}
