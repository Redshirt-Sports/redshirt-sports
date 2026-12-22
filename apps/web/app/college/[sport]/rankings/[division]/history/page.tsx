import type { Metadata } from "next";

import { requireLatestPoll } from "@/features/rankings/components/latest-poll-page";
import { RankingsHistory } from "@/features/rankings/components/rankings-history-page";
import RankingsTabSkeleton from "@/features/rankings/components/rankings-tab-skeleton";
import { rankingsHistoryMetaDescription } from "@/features/rankings/meta-descriptions";
import { pollDivisionLabel } from "@/features/rankings/rankings-widget-queries";
import { draftAwareParamsPage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";
import { sportNavLabel } from "@/lib/sport-nav";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sport: string; division: string }>;
}): Promise<Metadata> {
  const { sport, division } = await params;
  // 404s an unknown or never-published poll before it gets a title.
  await requireLatestPoll(sport, division);
  const divisionName = pollDivisionLabel(division);
  const sportLabel = sportNavLabel(sport, sport);
  return getPageMetadata(
    {
      title: `${sportLabel} ${divisionName} Poll History`,
      description: rankingsHistoryMetaDescription(sportLabel, divisionName),
      slug: `/college/${sport}/rankings/${division}/history`,
    },
    "published",
  );
}

export default function RankingsHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ sport: string; division: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  return draftAwareParamsPage(
    params,
    <RankingsTabSkeleton variant="history" />,
    async (resolved) => {
      const query = await searchParams;
      return <RankingsHistory {...resolved} query={query} />;
    },
  );
}
