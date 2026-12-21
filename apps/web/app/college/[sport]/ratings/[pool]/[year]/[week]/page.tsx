import type { Metadata } from "next";
import { Suspense } from "react";

import { ratingsTitle } from "@/features/ratings/components/ratings-header";
import {
  ratingsSort,
  WeekRatings,
} from "@/features/ratings/components/ratings-pages";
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
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, pool, year, week } = await params;
  const model = await loadRatingsWeek({ sport, pool, year, week });
  return getPageMetadata({
    title: `${model.week.year} ${model.week.label} ${ratingsTitle(model)}`,
    description: `${model.pool.name} strength of schedule, strength of record, and power ratings as published for ${model.week.year} ${model.week.label}. Archived exactly as published.`,
    slug: ratingsPaths(sport, pool).week(model.week.year, model.week.segment),
  });
}

export default function RatingsWeekPage(props: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<RatingsSkeleton />}>
      {Promise.all([props.params, props.searchParams]).then(
        ([{ sport, pool, year, week }, query]) => (
          <WeekRatings
            sport={sport}
            pool={pool}
            year={year}
            week={week}
            {...ratingsSort(query)}
          />
        ),
      )}
    </Suspense>
  );
}
