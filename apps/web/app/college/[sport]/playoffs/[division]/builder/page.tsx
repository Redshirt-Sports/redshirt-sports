import type { Metadata } from "next";
import { Suspense } from "react";

import { bracketBuilderName } from "@/features/brackets/bracket-builder";
import {
  bracketPaths,
  loadBracketBuilder,
} from "@/features/brackets/brackets-queries";
import { BracketBuilderSection } from "@/features/brackets/components/bracket-pages";
import { BracketSkeleton } from "@/features/brackets/components/bracket-skeleton";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; division: string }>;

/**
 * The reader's own bracket for this season: pick the field, pick the winners,
 * save an image or print it. 404s where the division has no playoff format.
 */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, division } = await params;
  const model = await loadBracketBuilder({ sport, division });
  const name = bracketBuilderName(division, model.year);
  return getPageMetadata({
    title: `${name} Builder`,
    description: `Make your own ${name}: choose the teams, pick every winner, then download it as an image or print it. Blank printable bracket included.`,
    slug: bracketPaths(sport, division).builder,
  });
}

export default function BracketBuilderPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BracketSkeleton />}>
      {params.then(({ sport, division }) => (
        <BracketBuilderSection sport={sport} division={division} />
      ))}
    </Suspense>
  );
}
