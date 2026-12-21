import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { JsonLdScript } from "@/components/json-ld";
import { getCachedBallotsByVoterCards } from "@/features/rankings/ballots-by-voter-queries";
import { BallotsByVoterPanel } from "@/features/rankings/components/ballots-by-voter-panel";
import { BallotsViewToggle } from "@/features/rankings/components/ballots-view-toggle";
import RankingsTabSkeleton from "@/features/rankings/components/rankings-tab-skeleton";
import { rankingsBallotsByVoterMetaDescription } from "@/features/rankings/meta-descriptions";
import { loadRankingsWeekShell } from "@/features/rankings/rankings-week-shell";
import { buildIndexedPageJsonLd } from "@/lib/page-json-ld";

export async function BallotsByVoterPage({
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
} & { query: { voter?: string }; fetchOptions: DynamicFetchOptions }) {
  const shell = await loadRankingsWeekShell({
    sport,
    division,
    year,
    week,
    fetchOptions,
  });

  const cards = await getCachedBallotsByVoterCards({
    year: shell.yearNumber,
    week: shell.weekNumber,
    division,
    sport: shell.sportParam,
  });

  if (!cards.length) {
    notFound();
  }

  return (
    <>
      <JsonLdScript
        id={`rankings-ballots-by-voter-${sport}-${division}-${year}-${week}`}
        data={buildIndexedPageJsonLd({
          pageType: "CollectionPage",
          name: `${year} ${shell.titleWeek} ${shell.divisionName} ${shell.sportLabel} Ballots by voter`,
          description: rankingsBallotsByVoterMetaDescription(
            shell.sportLabel,
            shell.divisionName,
            shell.titleWeek,
            year,
          ),
          path: shell.byVoterHref,
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: shell.sportLabel, path: `/college/${sport}/news` },
            { name: "Rankings", path: shell.rankingsIndexHref },
            {
              name: `${year} ${shell.titleWeek} ${shell.divisionName}`,
              path: shell.weekPath,
            },
            { name: "Ballots", path: shell.ballotsHref },
            { name: "By voter", path: shell.byVoterHref },
          ],
          items: cards.map((card) => ({
            name: card.name || "Voter",
            path: `${shell.byVoterHref}?voter=${card.slug}`,
          })),
        })}
      />
      <p className="pt-4 text-sm text-muted-foreground">
        {cards.length} voters · full 25-team ballot for each · diff vs the
        published consensus
      </p>

      <div className="pt-4">
        <BallotsViewToggle
          allBallotsHref={shell.ballotsHref}
          byVoterHref={shell.byVoterHref}
          active="by-voter"
        />
      </div>

      <Suspense fallback={<RankingsTabSkeleton variant="ballots" />}>
        <BallotsByVoterPanel
          cards={cards}
          ballotsHref={shell.ballotsHref}
          byVoterPath={shell.byVoterHref}
          initialVoterSlug={query.voter?.trim() || null}
        />
      </Suspense>
    </>
  );
}
