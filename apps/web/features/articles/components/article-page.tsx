import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { queryPostSlugData } from "@redshirt-sports/sanity/queries";
import type { QueryPostSlugDataResult } from "@redshirt-sports/sanity/types";
import { notFound } from "next/navigation";
import { toPlainText } from "next-sanity";

import { buildLogoUrl, PostPageJsonLd } from "@/components/json-ld";
import { LiveAdSlot } from "@/components/live-ad-slot";
import { DirectionalPageTransition } from "@/components/view-transitions/directional-page-transition";
import {
  articleListParams,
  getCachedArticleLists,
} from "@/features/articles/articles-queries";
import { ArticlePageContent } from "@/features/articles/components/article-page-content";
import { RankingsWidgetSlot } from "@/features/rankings/components/rankings-widget-slot";
import { findSport } from "@/features/rankings/vote-ballot";
import { WORDS_PER_MINUTE } from "@/lib/constants";
import { fetchGlobalSeoSettings } from "@/lib/global-seo-settings";
import { sanityFetchPage } from "@/lib/sanity-fetch";

export async function ArticlePage({
  slug,
  perspective,
  stega,
}: { slug: string } & DynamicFetchOptions) {
  const [{ data }, settings] = await Promise.all([
    sanityFetchPage({
      query: queryPostSlugData,
      params: { slug },
      perspective,
      stega,
    }) as Promise<{ data: QueryPostSlugDataResult | null }>,
    fetchGlobalSeoSettings(perspective),
  ]);

  if (!data) {
    notFound();
  }

  const plainText = toPlainText(data.body);
  const wordCount = plainText.split(/\s+/).filter(Boolean).length;
  const readingTimeMinutes = Math.ceil(wordCount / WORDS_PER_MINUTE);

  const sportSlug = data.sport?.slug;
  const rankedSport = sportSlug ? findSport(sportSlug) : null;
  const lists = await getCachedArticleLists({
    params: articleListParams(data),
    perspective,
    stega,
  });

  return (
    <DirectionalPageTransition>
      <PostPageJsonLd
        article={data}
        publisher={{
          siteBrand: settings?.siteBrand,
          logo: buildLogoUrl(settings?.logo),
        }}
      />
      <ArticlePageContent
        post={{ ...data, ...lists }}
        slug={slug}
        readingTimeMinutes={readingTimeMinutes}
        favoritesIconUrl={settings?.googleFavoritesIcon}
        adSlot={
          <LiveAdSlot
            placement="article-sidebar"
            sportSlugs={sportSlug ? [sportSlug] : []}
            fetchOptions={{ perspective, stega }}
            className="w-full max-w-[300px]"
          />
        }
        rankings={
          rankedSport ? <RankingsWidgetSlot sport={rankedSport} /> : null
        }
      />
    </DirectionalPageTransition>
  );
}
