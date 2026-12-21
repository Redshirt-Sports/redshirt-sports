import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";

import { BallotsPage } from "@/features/rankings/components/ballots-page";
import RankingsTabSkeleton from "@/features/rankings/components/rankings-tab-skeleton";
import { rankingsBallotsMetaDescription } from "@/features/rankings/meta-descriptions";
import { loadRankingsWeekShell } from "@/features/rankings/rankings-week-shell";
import { draftAwareParamsPage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";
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
  const [{ sport, division, year, week }, fetchOptions] = await Promise.all([
    params,
    getDynamicFetchOptions(),
  ]);
  const shell = await loadRankingsWeekShell({
    sport,
    division,
    year,
    week,
    fetchOptions,
  });
  return getPageMetadata(
    {
      title: `${year} ${shell.titleWeek} ${shell.divisionName} ${shell.sportLabel} Ballots`,
      description: rankingsBallotsMetaDescription(
        shell.sportLabel,
        shell.divisionName,
        shell.titleWeek,
        year,
      ),
      slug: `${shell.weekPath}/ballots`,
    },
    fetchOptions.perspective,
  );
}

export default function RankingsBallotsPage({
  params,
  searchParams,
}: {
  params: Promise<{
    sport: string;
    division: string;
    year: string;
    week: string;
  }>;
  searchParams: Promise<{ voters?: string; voter?: string }>;
}) {
  return draftAwareParamsPage(
    params,
    <RankingsTabSkeleton variant="ballots" />,
    async (resolved, options) => {
      const query = await searchParams;
      return <BallotsPage {...resolved} query={query} fetchOptions={options} />;
    },
  );
}
