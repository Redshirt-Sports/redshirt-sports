import type { Metadata } from "next";
import { Suspense } from "react";

import { loadBracketPage } from "@/features/brackets/brackets-queries";
import {
  bracketDescription,
  bracketTitle,
} from "@/features/brackets/components/bracket-page-view";
import { ProjectionBracket } from "@/features/brackets/components/bracket-pages";
import { BracketSkeleton } from "@/features/brackets/components/bracket-skeleton";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{
  sport: string;
  division: string;
  year: string;
  week: string;
}>;

/** One week's projection, kept after newer weeks and the official field. */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, division, year, week } = await params;
  const model = await loadBracketPage({ sport, division, year, week });
  return getPageMetadata({
    title: bracketTitle(model.edition),
    description: bracketDescription(model.edition),
    slug: `/college/${sport}/playoffs/${division}/${year}/projections/${week}`,
  });
}

export default function ProjectionBracketPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BracketSkeleton />}>
      {params.then(({ sport, division, year, week }) => (
        <ProjectionBracket
          sport={sport}
          division={division}
          year={year}
          week={week}
        />
      ))}
    </Suspense>
  );
}
