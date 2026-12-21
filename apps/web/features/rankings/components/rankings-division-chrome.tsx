import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";

import { RankingsDivisionChromeClient } from "@/features/rankings/components/rankings-division-chrome-client";
import { loadRankingsDivisionShell } from "@/features/rankings/rankings-week-shell";

export async function RankingsDivisionChrome({
  params,
}: {
  params: Promise<{ sport: string; division: string }>;
}) {
  const [{ sport, division }, fetchOptions] = await Promise.all([
    params,
    getDynamicFetchOptions(),
  ]);
  const shell = await loadRankingsDivisionShell({
    sport,
    division,
    fetchOptions,
  });

  return (
    <RankingsDivisionChromeClient
      sport={sport}
      sportLabel={shell.sportLabel}
      division={division}
      divisionName={shell.divisionName}
      rankingsIndexHref={shell.rankingsIndexHref}
      fallbackYear={String(shell.yearNumber)}
      fallbackWeekSegment={shell.weekSegment}
    />
  );
}
