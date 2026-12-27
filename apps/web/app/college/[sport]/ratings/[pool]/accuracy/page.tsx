import type { Metadata } from "next";
import { Suspense } from "react";

import {
  Accuracy,
  accuracyDescription,
  accuracyTitle,
} from "@/features/ratings/components/ratings-pages";
import { RatingsSkeleton } from "@/features/ratings/components/ratings-skeleton";
import { ratingsPaths } from "@/features/ratings/format";
import { requirePool } from "@/features/ratings/ratings-queries";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; pool: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, pool } = await params;
  const found = await requirePool(sport, pool);
  return getPageMetadata({
    title: accuracyTitle(found.name),
    description: accuracyDescription(found.name),
    slug: ratingsPaths(sport, pool).accuracy,
  });
}

export default function RatingsAccuracyPage(props: { params: Params }) {
  return (
    <Suspense fallback={<RatingsSkeleton />}>
      {props.params.then(({ sport, pool }) => (
        <Accuracy sport={sport} pool={pool} />
      ))}
    </Suspense>
  );
}
