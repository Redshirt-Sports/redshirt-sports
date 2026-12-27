import type { Metadata } from "next";
import { Suspense } from "react";

import {
  bracketPaths,
  loadLatestBracketPage,
} from "@/features/brackets/brackets-queries";
import {
  bracketDescription,
  bracketTitle,
} from "@/features/brackets/components/bracket-page-view";
import { LatestBracket } from "@/features/brackets/components/bracket-pages";
import { BracketSkeleton } from "@/features/brackets/components/bracket-skeleton";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; division: string }>;

/**
 * The stable URL for a division's bracket: the newest season's official
 * bracket once published, else its latest projection. Renders, never
 * redirects; 404s until any bracket is published.
 */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, division } = await params;
  const model = await loadLatestBracketPage({ sport, division });
  return getPageMetadata({
    title: bracketTitle(model.edition),
    description: bracketDescription(model.edition),
    slug: bracketPaths(sport, division).landing,
  });
}

export default function LatestBracketPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BracketSkeleton />}>
      {params.then(({ sport, division }) => (
        <LatestBracket sport={sport} division={division} />
      ))}
    </Suspense>
  );
}
