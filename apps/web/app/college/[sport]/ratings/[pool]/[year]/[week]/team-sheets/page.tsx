import type { Metadata } from "next";
import { Suspense } from "react";

import { TeamSheets } from "@/features/ratings/components/ratings-pages";
import { RatingsSkeleton } from "@/features/ratings/components/ratings-skeleton";
import { ratingsPaths } from "@/features/ratings/format";
import { loadRatingsWeek } from "@/features/ratings/ratings-queries";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{
  sport: string;
  pool: string;
  year: string;
  week: string;
}>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, pool, year, week } = await params;
  const model = await loadRatingsWeek({ sport, pool, year, week });
  return getPageMetadata({
    title: `${model.week.year} ${model.week.label} ${model.pool.name} Team Sheets`,
    slug: ratingsPaths(sport, pool).teamSheets(
      model.week.year,
      model.week.segment,
    ),
    noIndex: true,
  });
}

/**
 * Every team's sheet on one page, one per printed page, in SOR order. Each
 * sheet has the team's slug as its anchor, so team pages and opponents link in.
 */
export default function TeamSheetsPage(props: { params: Params }) {
  return (
    <Suspense fallback={<RatingsSkeleton />}>
      {props.params.then(({ sport, pool, year, week }) => (
        <TeamSheets sport={sport} pool={pool} year={year} week={week} />
      ))}
    </Suspense>
  );
}
