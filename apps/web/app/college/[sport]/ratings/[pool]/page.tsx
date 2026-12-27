import type { Metadata } from "next";
import { Suspense } from "react";

import { ratingsTitle } from "@/features/ratings/components/ratings-header";
import {
  LatestRatings,
  ratingsSort,
} from "@/features/ratings/components/ratings-pages";
import { RatingsSkeleton } from "@/features/ratings/components/ratings-skeleton";
import { ratingsPaths } from "@/features/ratings/format";
import { loadRatingsWeek } from "@/features/ratings/ratings-queries";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; pool: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The stable URL for a pool: always the latest published week. 404s until the
 * first week is published, so an unlaunched pool is never indexed.
 */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, pool } = await params;
  const model = await loadRatingsWeek({ sport, pool });
  return getPageMetadata({
    title: `${ratingsTitle(model)} (${model.week.year})`,
    description: `${model.pool.name} strength of schedule, strength of record, and power ratings for ${model.week.year} ${model.week.label}, counting only ${model.pool.name}-vs-${model.pool.name} games. Every number shows its work.`,
    slug: ratingsPaths(sport, pool).latest,
  });
}

export default function LatestRatingsPage(props: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<RatingsSkeleton />}>
      {Promise.all([props.params, props.searchParams]).then(
        ([{ sport, pool }, query]) => (
          <LatestRatings sport={sport} pool={pool} {...ratingsSort(query)} />
        ),
      )}
    </Suspense>
  );
}
