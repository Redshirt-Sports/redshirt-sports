import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { JsonLdScript } from "@/components/json-ld";
import { getCachedBallotsPageMatrix } from "@/features/rankings/ballots-queries";
import { BallotsMatrixPanel } from "@/features/rankings/components/ballots-matrix-panel";
import { BallotsViewToggle } from "@/features/rankings/components/ballots-view-toggle";
import RankingsTabSkeleton from "@/features/rankings/components/rankings-tab-skeleton";
import { rankingsBallotsMetaDescription } from "@/features/rankings/meta-descriptions";
import { loadRankingsWeekShell } from "@/features/rankings/rankings-week-shell";
import { resolveVoterHighlightUserIds } from "@/features/rankings/voter-ballot-slug";
import { buildIndexedPageJsonLd } from "@/lib/page-json-ld";

export async function BallotsPage({
  sport,
  division,
  year,
  week,
  query,
  fetchOptions,
}: {
  sport: string;
  division: string;
  year: string;
  week: string;
} & {
  query: { voters?: string; voter?: string };
  fetchOptions: DynamicFetchOptions;
}) {
  const shell = await loadRankingsWeekShell({
    sport,
    division,
    year,
    week,
    fetchOptions,
  });
  const matrix = await getCachedBallotsPageMatrix({
    year: shell.yearNumber,
    week: shell.weekNumber,
    division,
    sport: shell.sportParam,
  });

  if (!matrix) {
    notFound();
  }

  const highlightTokens = [
    ...(query.voter ? [query.voter.trim()] : []),
    ...(query.voters
      ?.split(",")
      .map((t) => t.trim())
      .filter(Boolean) ?? []),
  ];
  const highlightVoterIds = resolveVoterHighlightUserIds(
    highlightTokens,
    matrix.voters,
  );

  return (
    <>
      <JsonLdScript
        id={`rankings-ballots-${sport}-${division}-${year}-${week}`}
        data={buildIndexedPageJsonLd({
          pageType: "CollectionPage",
          name: `${year} ${shell.titleWeek} ${shell.divisionName} ${shell.sportLabel} Ballots`,
          description: rankingsBallotsMetaDescription(
            shell.sportLabel,
            shell.divisionName,
            shell.titleWeek,
            year,
          ),
          path: shell.ballotsHref,
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: shell.sportLabel, path: `/college/${sport}/news` },
            { name: "Rankings", path: shell.rankingsIndexHref },
            {
              name: `${year} ${shell.titleWeek} ${shell.divisionName}`,
              path: shell.weekPath,
            },
            { name: "Ballots", path: shell.ballotsHref },
          ],
          items: matrix.voters.map((voter) => ({
            name: voter.label,
            path: `${shell.byVoterHref}?voter=${voter.slug}`,
          })),
        })}
      />
      <p className="pt-4 text-sm text-muted-foreground">
        {matrix.ballotsCounted} ballots counted
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
        <BallotsViewToggle
          allBallotsHref={shell.ballotsHref}
          byVoterHref={shell.byVoterHref}
          active="matrix"
        />
      </div>

      <div className="min-w-0 pt-4">
        <Suspense fallback={<RankingsTabSkeleton variant="ballots" />}>
          <BallotsMatrixPanel
            matrix={matrix}
            highlightVoterIds={highlightVoterIds}
          />
        </Suspense>
      </div>
    </>
  );
}
