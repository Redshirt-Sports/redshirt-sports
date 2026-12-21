import {
  getDynamicFetchOptions,
  sanityFetchMetadata,
} from "@redshirt-sports/sanity/live";
import { sportInfoBySlug } from "@redshirt-sports/sanity/queries";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import RankingsIndexRouteLoading from "@/app/college/[sport]/rankings/(index)/loading";
import { RankingsIndex } from "@/features/rankings/components/rankings-index";
import { sportRankingsHubMetaDescription } from "@/features/rankings/meta-descriptions";
import { validateSport } from "@/features/rankings/vote-ballot";
import { draftAwareParamsPage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";
import { sportNavLabel } from "@/lib/sport-nav";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sport: string }>;
}): Promise<Metadata> {
  const { sport: sportSlug } = await params;
  const sport = validateSport(sportSlug);
  if (!sport) {
    notFound();
  }
  const { perspective } = await getDynamicFetchOptions();

  const { data: sportData } = await sanityFetchMetadata({
    query: sportInfoBySlug,
    params: { slug: sport },
    perspective,
  });

  if (!sportData?.title) {
    notFound();
  }

  const sportLabel = sportNavLabel(sport, sportData.title);

  return getPageMetadata(
    {
      title: `${sportLabel} Rankings`,
      description: sportRankingsHubMetaDescription(sportLabel),
      slug: `/college/${sport}/rankings`,
    },
    perspective,
  );
}

export default async function SportRankingsIndexPage({
  params,
}: {
  params: Promise<{ sport: string }>;
}) {
  return draftAwareParamsPage(
    params,
    <RankingsIndexRouteLoading />,
    async ({ sport }, options) => <RankingsIndex sport={sport} {...options} />,
  );
}
