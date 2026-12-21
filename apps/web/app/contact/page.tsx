import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";

import { ContactPageBody } from "@/features/contact/components/contact-page-body";
import { draftAwarePage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";
import { contactPageMetaDescription } from "@/lib/page-meta-descriptions";

export async function generateMetadata(): Promise<Metadata> {
  const { perspective } = await getDynamicFetchOptions();
  return getPageMetadata(
    {
      title: "Contact",
      description: contactPageMetaDescription(),
      slug: "/contact",
    },
    perspective,
  );
}

export default async function ContactPage() {
  return draftAwarePage(null, async (options) => (
    <ContactPageBody {...options} />
  ));
}
