import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";

import HomeRouteLoading from "@/app/home-route-loading";
import { HomePageBody } from "@/features/home/components/home-page-body";
import { draftAwarePage } from "@/lib/draft-cache";
import {
  fetchGlobalSeoSettings,
  getPageMetadata,
} from "@/lib/global-seo-settings";

export async function generateMetadata(): Promise<Metadata> {
  const { perspective } = await getDynamicFetchOptions();
  const settings = await fetchGlobalSeoSettings(perspective);

  return getPageMetadata(
    {
      title: settings?.siteTitle,
      description: settings?.siteDescription,
      slug: "/",
      includeBrandInTitle: true,
    },
    perspective,
  );
}

export default async function HomePage() {
  return draftAwarePage(<HomeRouteLoading />, async (options) => (
    <HomePageBody {...options} />
  ));
}
