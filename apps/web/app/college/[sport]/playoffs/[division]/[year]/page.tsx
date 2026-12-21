import type { Metadata } from "next";
import { Suspense } from "react";

import {
  bracketSeasonPath,
  loadBracketPage,
} from "@/features/brackets/brackets-queries";
import {
  bracketDescription,
  bracketTitle,
} from "@/features/brackets/components/bracket-page-view";
import { SeasonBracket } from "@/features/brackets/components/bracket-pages";
import { BracketSkeleton } from "@/features/brackets/components/bracket-skeleton";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; division: string; year: string }>;

/**
 * The season's bracket: the official one once the committee's field is
 * published, until then the newest projection. 404s until something is published.
 * The newest season shows exactly what the division's landing page shows, so
 * it names the landing page as canonical; older seasons are their own.
 */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, division, year } = await params;
  const model = await loadBracketPage({ sport, division, year });
  return getPageMetadata({
    title: bracketTitle(model.edition),
    description: bracketDescription(model.edition),
    slug: bracketSeasonPath(model),
  });
}

export default function SeasonBracketPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BracketSkeleton />}>
      {params.then(({ sport, division, year }) => (
        <SeasonBracket sport={sport} division={division} year={year} />
      ))}
    </Suspense>
  );
}
