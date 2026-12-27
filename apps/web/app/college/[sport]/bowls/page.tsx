import type { Metadata } from "next";
import { Suspense } from "react";

import {
  bowlDescription,
  bowlTitle,
  loadLatestBowlPage,
} from "@/features/bowls/bowls-queries";
import { LatestBowls } from "@/features/bowls/components/bowl-pages";
import { BowlSkeleton } from "@/features/bowls/components/bowl-skeleton";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string }>;

/**
 * The stable URL for bowls: the newest season's official lineup once
 * published, else its newest projection. Renders, never redirects; 404s
 * until any projection is published.
 */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport } = await params;
  const model = await loadLatestBowlPage({ sport });
  return getPageMetadata({
    title: bowlTitle(model.edition),
    description: bowlDescription(model.edition),
    slug: `/college/${sport}/bowls`,
  });
}

export default function LatestBowlsPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BowlSkeleton />}>
      {params.then(({ sport }) => (
        <LatestBowls sport={sport} />
      ))}
    </Suspense>
  );
}
