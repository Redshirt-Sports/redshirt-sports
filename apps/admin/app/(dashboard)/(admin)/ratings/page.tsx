import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  RatingsSection,
  RatingsSectionSkeleton,
} from "@/features/ratings/components/ratings-section";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader eyebrow="Computer ratings" title="Ratings &amp; SOS">
        Pool-only ratings: strength of record, power, and strength of schedule
        counted only on games between pool members. The cron handles the
        weekend; use this page to run it early, backfill a season, review a
        draft, publish, or roll back.
      </PageHeader>
      <Suspense fallback={<RatingsSectionSkeleton />}>
        <RatingsSection />
      </Suspense>
    </div>
  );
}
