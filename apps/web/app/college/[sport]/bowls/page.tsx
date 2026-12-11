import type { Metadata } from "next";
import { Suspense } from "react";

import { BowlPageView } from "@/components/bowls/bowl-page-view";
import { BowlSkeleton } from "@/components/bowls/bowl-skeleton";
import { JsonLdScript } from "@/components/json-ld";
import {
  bowlDescription,
  bowlTitle,
  loadLatestBowlPage,
} from "@/lib/bowl-data";
import { bowlPageJsonLd } from "@/lib/bowl-json-ld";
import {
  fetchGlobalSeoSettings,
  getPageMetadata,
} from "@/lib/global-seo-settings";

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

async function LatestBowls({ params }: { params: Params }) {
  const { sport } = await params;
  const [model, settings] = await Promise.all([
    loadLatestBowlPage({ sport }),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bowls-${sport}`}
        data={bowlPageJsonLd(model.edition, `/college/${sport}/bowls`)}
      />
      <BowlPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export default function LatestBowlsPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BowlSkeleton />}>
      <LatestBowls params={params} />
    </Suspense>
  );
}
