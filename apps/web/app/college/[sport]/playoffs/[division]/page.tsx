import type { Metadata } from "next";
import { Suspense } from "react";

import {
  BracketPageView,
  bracketDescription,
  bracketTitle,
} from "@/components/bracket/bracket-page-view";
import { BracketSkeleton } from "@/components/bracket/bracket-skeleton";
import { JsonLdScript } from "@/components/json-ld";
import { bracketPaths, loadLatestBracketPage } from "@/lib/bracket-data";
import { bracketPageJsonLd } from "@/lib/bracket-json-ld";
import {
  fetchGlobalSeoSettings,
  getPageMetadata,
} from "@/lib/global-seo-settings";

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

async function LatestBracket({ params }: { params: Params }) {
  const { sport, division } = await params;
  // The settings are already fetched for this page's metadata.
  const [model, settings] = await Promise.all([
    loadLatestBracketPage({ sport, division }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bracket-${sport}-${division}`}
        data={bracketPageJsonLd(
          model.edition,
          bracketPaths(sport, division).landing,
        )}
      />
      <BracketPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export default function LatestBracketPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BracketSkeleton />}>
      <LatestBracket params={params} />
    </Suspense>
  );
}
