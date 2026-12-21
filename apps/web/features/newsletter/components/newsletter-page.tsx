import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { queryNewsletterPreview } from "@redshirt-sports/sanity/queries";

import { NewsletterPageContent } from "@/features/newsletter/components/newsletter-page-content";
import { getCachedPollOptions } from "@/features/newsletter/newsletter-queries";
import { sanityFetchPage } from "@/lib/sanity-fetch";

/** /newsletter: recent issues to preview and the signup form with its polls. */
export async function NewsletterPage({
  perspective,
  stega,
}: DynamicFetchOptions) {
  const [{ data }, polls] = await Promise.all([
    sanityFetchPage({ query: queryNewsletterPreview, perspective, stega }),
    getCachedPollOptions(),
  ]);
  return <NewsletterPageContent posts={data ?? []} polls={polls} />;
}
