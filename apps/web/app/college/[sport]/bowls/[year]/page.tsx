import type { Metadata } from "next";
import { Suspense } from "react";

import { BowlPageView } from "@/components/bowls/bowl-page-view";
import { BowlSkeleton } from "@/components/bowls/bowl-skeleton";
import {
  bowlDescription,
  bowlTitle,
  loadBowlSeasonPage,
} from "@/lib/bowl-data";
import {
  fetchGlobalSeoSettings,
  getPageMetadata,
} from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; year: string }>;

/** A season's bowls: the official lineup once published, else the newest projection. */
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
    slug: `/college/${sport}/bowls/${year}`,
  });
}

async function SeasonBowls({ params }: { params: Params }) {
  const { sport, year } = await params;
  const [model, settings] = await Promise.all([
    loadBowlSeasonPage({ sport, year }),
    fetchGlobalSeoSettings(),
  ]);
  return <BowlPageView model={model} logo={settings?.footerLogo} />;
}

export default function SeasonBowlsPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BowlSkeleton />}>
      <SeasonBowls params={params} />
    </Suspense>
  );
}
