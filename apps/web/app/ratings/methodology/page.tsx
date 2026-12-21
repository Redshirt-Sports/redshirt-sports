import type { Metadata } from "next";
import { Suspense } from "react";

import {
  DESCRIPTION,
  RatingsMethodologyPage,
  TITLE,
} from "@/features/ratings/components/ratings-methodology-page";
import { RatingsSkeleton } from "@/features/ratings/components/ratings-skeleton";
import { RATINGS_METHODOLOGY_PATH } from "@/features/ratings/format";
import { getPageMetadata } from "@/lib/global-seo-settings";

export async function generateMetadata(): Promise<Metadata> {
  return getPageMetadata({
    title: TITLE,
    description: DESCRIPTION,
    slug: RATINGS_METHODOLOGY_PATH,
  });
}

export default function Page() {
  return (
    <Suspense fallback={<RatingsSkeleton />}>
      <RatingsMethodologyPage />
    </Suspense>
  );
}
