import type { Metadata } from "next";
import { Suspense } from "react";

import { BowlPageView } from "@/components/bowls/bowl-page-view";
import { BowlSkeleton } from "@/components/bowls/bowl-skeleton";
import { JsonLdScript } from "@/components/json-ld";
import {
  bowlDescription,
  bowlTitle,
  loadBowlProjectionPage,
} from "@/lib/bowl-data";
import { bowlPageJsonLd } from "@/lib/bowl-json-ld";
import {
  fetchGlobalSeoSettings,
  getPageMetadata,
} from "@/lib/global-seo-settings";

type Params = Promise<{
  sport: string;
  year: string;
  author: string;
  week: string;
}>;

/** One writer's projection for a week, kept after newer weeks. */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const input = await params;
  const model = await loadBowlProjectionPage(input);
  return getPageMetadata({
    title: `${bowlTitle(model.edition)}${model.edition.author ? ` by ${model.edition.author.name}` : ""}`,
    description: bowlDescription(model.edition),
    slug: `/college/${input.sport}/bowls/${input.year}/projections/${input.author}/${input.week}`,
  });
}

async function ProjectionBowls({ params }: { params: Params }) {
  const input = await params;
  const [model, settings] = await Promise.all([
    loadBowlProjectionPage(input),
    fetchGlobalSeoSettings(),
  ]);
  return (
    <>
      <JsonLdScript
        id={`bowls-${input.sport}-${input.year}-${input.author}-${input.week}`}
        data={bowlPageJsonLd(
          model.edition,
          `/college/${input.sport}/bowls/${input.year}/projections/${input.author}/${input.week}`,
        )}
      />
      <BowlPageView model={model} logo={settings?.footerLogo} />
    </>
  );
}

export default function ProjectionBowlsPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BowlSkeleton />}>
      <ProjectionBowls params={params} />
    </Suspense>
  );
}
