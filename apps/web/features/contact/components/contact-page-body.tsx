import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { querySettingsData } from "@redshirt-sports/sanity/queries";
import type { ContactPage as ContactPageJsonLd, WithContext } from "schema-dts";

import { JsonLdScript, websiteId } from "@/components/json-ld";
import { ContactPageContent } from "@/features/contact/components/contact-page-content";
import { getBaseUrl, getSiteEmailDomain } from "@/lib/get-base-url";
import { fetchGlobalSeoSettings } from "@/lib/global-seo-settings";
import { contactPageMetaDescription } from "@/lib/page-meta-descriptions";
import { sanityFetchPage } from "@/lib/sanity-fetch";

const baseUrl = getBaseUrl();

const contactPageJsonLd: WithContext<ContactPageJsonLd> = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  "@id": `${baseUrl}/contact`,
  name: "Contact",
  description: contactPageMetaDescription(),
  url: `${baseUrl}/contact`,
  isPartOf: {
    "@type": "WebSite",
    "@id": websiteId,
  },
  inLanguage: "en-US",
  breadcrumb: {
    "@type": "BreadcrumbList",
    "@id": `${baseUrl}/contact#breadcrumb`,
    name: "Contact Breadcrumbs",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${baseUrl}`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Contact",
        item: `${baseUrl}/contact`,
      },
    ],
  },
};

export async function ContactPageBody({
  perspective,
  stega,
}: DynamicFetchOptions) {
  const [{ data: settings }, seoSettings] = await Promise.all([
    sanityFetchPage({
      query: querySettingsData,
      perspective,
      stega,
    }),
    fetchGlobalSeoSettings(perspective),
  ]);

  const emailDomain = getSiteEmailDomain();
  const contactEmail =
    settings?.contactEmail?.trim() || `contact@${emailDomain}`;

  return (
    <>
      <JsonLdScript data={contactPageJsonLd} id="contact-page-json-ld" />
      <ContactPageContent
        contactEmail={contactEmail}
        socialLinks={seoSettings?.socialLinks ?? null}
      />
    </>
  );
}
