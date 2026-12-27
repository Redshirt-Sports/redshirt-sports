import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { queryHomeFeed } from "@redshirt-sports/sanity/queries";
import type { WebPage, WithContext } from "schema-dts";

import { JsonLdScript, organizationId, websiteId } from "@/components/json-ld";
import { LiveAdSlot } from "@/components/live-ad-slot";
import {
  HomePageContent,
  type HomePost,
} from "@/features/home/components/home-page-content";
import { RankingsWidgetSlot } from "@/features/rankings/components/rankings-widget-slot";
import { getBaseUrl } from "@/lib/get-base-url";
import { fetchGlobalSeoSettings } from "@/lib/global-seo-settings";
import { sanityFetchPage } from "@/lib/sanity-fetch";

const baseUrl = getBaseUrl();

export async function HomePageBody({
  perspective,
  stega,
}: DynamicFetchOptions) {
  const [{ data: feedPosts }, settings] = await Promise.all([
    sanityFetchPage({ query: queryHomeFeed, perspective, stega }),
    fetchGlobalSeoSettings(perspective),
  ]);

  const posts = (feedPosts ?? []) as HomePost[];
  const fetchOptions = { perspective, stega };

  const webPageJson: WithContext<WebPage> = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": baseUrl,
    url: baseUrl,
    name: settings?.siteTitle ?? process.env.NEXT_PUBLIC_APP_NAME,
    description: settings?.siteDescription ?? undefined,
    isPartOf: {
      "@type": "WebSite",
      "@id": websiteId,
    },
    about: {
      "@id": organizationId,
    },
    inLanguage: "en-US",
    datePublished: "2021-12-13T00:00:00-07:00",
    dateModified: posts[0]?.publishedAt || "2021-12-13T00:00:00-07:00",
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: baseUrl,
        },
      ],
    },
  };

  return (
    <>
      <JsonLdScript data={webPageJson} id="home-webpage-json-ld" />
      <HomePageContent
        posts={posts}
        rankings={<RankingsWidgetSlot />}
        leaderboardAd={
          <LiveAdSlot
            placement="home-leaderboard"
            fetchOptions={fetchOptions}
            className="mt-8 max-w-full"
          />
        }
        sidebarAd={
          <LiveAdSlot placement="home-sidebar" fetchOptions={fetchOptions} />
        }
      />
    </>
  );
}
