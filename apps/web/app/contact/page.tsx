import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";

import { PageIntroSkeleton } from "@/components/page-intro-skeleton";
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

export default function ContactPage() {
  return draftAwarePage(<PageIntroSkeleton />, async (options) => (
    <ContactPageBody {...options} />
  ));
}
