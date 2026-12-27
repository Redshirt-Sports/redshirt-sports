import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { authorsListNotArchived } from "@redshirt-sports/sanity/queries";
import type { AboutPage as AboutPageSchema, WithContext } from "schema-dts";

import { JsonLdScript, organizationId, websiteId } from "@/components/json-ld";
import { AboutPageContent } from "@/features/about/components/about-page-content";
import { getBaseUrl } from "@/lib/get-base-url";
import { sanityFetchPage } from "@/lib/sanity-fetch";

const aboutPageJsonLd: WithContext<AboutPageSchema> = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  "@id": `${getBaseUrl()}/about`,
  name: "About",
  url: `${getBaseUrl()}/about`,
  description: `Meet the team at ${process.env.NEXT_PUBLIC_APP_NAME}. Independent coverage of college sports at every level, plus transparent Top 25 rankings.`,
  publisher: { "@type": "Organization", "@id": organizationId },
  isPartOf: {
    "@type": "WebSite",
    "@id": websiteId,
  },
  inLanguage: "en-US",
  breadcrumb: {
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${getBaseUrl()}`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "About",
        item: `${getBaseUrl()}/about`,
      },
    ],
  },
};

export async function AboutPageBody({
  perspective,
  stega,
}: DynamicFetchOptions) {
  const { data: authors } = await sanityFetchPage({
    query: authorsListNotArchived,
    perspective,
    stega,
  });

  return (
    <>
      <JsonLdScript data={aboutPageJsonLd} id="about-page-json-ld" />
      <AboutPageContent authors={authors ?? []} />
    </>
  );
}
