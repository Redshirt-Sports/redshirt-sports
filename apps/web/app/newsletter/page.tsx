import type { Metadata } from "next";

import { NewsletterPage } from "@/features/newsletter/components/newsletter-page";
import { NewsletterPageContent } from "@/features/newsletter/components/newsletter-page-content";
import { draftAwarePage } from "@/lib/draft-cache";

export const metadata: Metadata = {
  title: "Newsletter",
  description:
    "The Week in College Sports: every Redshirt Sports story from the week in your inbox Sunday morning, from FBS to Division III. Plus our Top 25, ratings and playoff projections.",
  alternates: { canonical: "/newsletter" },
};

export default async function Page() {
  return draftAwarePage(
    <NewsletterPageContent posts={null} polls={[]} />,
    async (options) => <NewsletterPage {...options} />,
  );
}
