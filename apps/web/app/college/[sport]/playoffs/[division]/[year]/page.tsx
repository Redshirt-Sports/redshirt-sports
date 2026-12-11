import type { Metadata } from "next";
import { Suspense } from "react";

import {
  BracketPageView,
  bracketDescription,
  bracketTitle,
} from "@/components/bracket/bracket-page-view";
import { BracketSkeleton } from "@/components/bracket/bracket-skeleton";
import { JsonLdScript } from "@/components/json-ld";
import { bracketSeasonPath, loadBracketPage } from "@/lib/bracket-data";
import { bracketPageJsonLd } from "@/lib/bracket-json-ld";
import {
  fetchGlobalSeoSettings,
  getPageMetadata,
} from "@/lib/global-seo-settings";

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

async function SeasonBracket({ params }: { params: Params }) {
  const { sport, division, year } = await params;
  // The settings are already fetched for this page's metadata.
  const [model, settings] = await Promise.all([
    loadBracketPage({ sport, division, year }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bracket-${sport}-${division}-${year}`}
        data={bracketPageJsonLd(model.edition, bracketSeasonPath(model))}
      />
      <BracketPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export default function SeasonBracketPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BracketSkeleton />}>
      <SeasonBracket params={params} />
    </Suspense>
  );
}
