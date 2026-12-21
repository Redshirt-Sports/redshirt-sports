import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";

import { AboutPageBody } from "@/features/about/components/about-page-body";
import { draftAwarePage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";

export async function generateMetadata(): Promise<Metadata> {
  const { perspective } = await getDynamicFetchOptions();
  return getPageMetadata(
    {
      title: "About",
      description: `Meet the team at ${process.env.NEXT_PUBLIC_APP_NAME}. Independent coverage of college sports at every level, plus transparent Top 25 rankings.`,
      slug: "/about",
    },
    perspective,
  );
}

export default async function AboutPage() {
  return draftAwarePage(null, async (options) => (
    <AboutPageBody {...options} />
  ));
}
