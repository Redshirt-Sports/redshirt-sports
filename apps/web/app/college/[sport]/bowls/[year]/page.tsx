import type { Metadata } from "next";
import { Suspense } from "react";

import { BowlPageView } from "@/components/bowls/bowl-page-view";
import { BowlSkeleton } from "@/components/bowls/bowl-skeleton";
import { JsonLdScript } from "@/components/json-ld";
import {
  bowlDescription,
  bowlSeasonPath,
  bowlTitle,
  loadBowlSeasonPage,
} from "@/lib/bowl-data";
import { bowlPageJsonLd } from "@/lib/bowl-json-ld";
import {
  fetchGlobalSeoSettings,
  getPageMetadata,
} from "@/lib/global-seo-settings";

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

async function SeasonBowls({ params }: { params: Params }) {
  const { sport, year } = await params;
  const [model, settings] = await Promise.all([
    loadBowlSeasonPage({ sport, year }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bowls-${sport}-${year}`}
        data={bowlPageJsonLd(model.edition, bowlSeasonPath(model))}
      />
      <BowlPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export default function SeasonBowlsPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BowlSkeleton />}>
      <SeasonBowls params={params} />
    </Suspense>
  );
}
