import type { Metadata } from "next";
import { Suspense } from "react";

import {
  bowlDescription,
  bowlSeasonPath,
  bowlTitle,
  loadBowlSeasonPage,
} from "@/features/bowls/bowls-queries";
import { SeasonBowls } from "@/features/bowls/components/bowl-pages";
import { BowlSkeleton } from "@/features/bowls/components/bowl-skeleton";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; year: string }>;

/**
 * A season's bowls: the official lineup once published, else the newest
 * projection. The newest season is what /college/[sport]/bowls shows, so it
 * names that page as canonical; older seasons are their own.
 */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, year } = await params;
  const model = await loadBowlSeasonPage({ sport, year });
  return getPageMetadata({
    title: bowlTitle(model.edition),
    description: bowlDescription(model.edition),
    slug: bowlSeasonPath(model),
  });
}

export default function SeasonBowlsPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BowlSkeleton />}>
      {params.then(({ sport, year }) => (
        <SeasonBowls sport={sport} year={year} />
      ))}
    </Suspense>
  );
}
