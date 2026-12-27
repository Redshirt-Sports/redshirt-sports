import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  DuplicateQueueSection,
  DuplicateQueueSectionSkeleton,
} from "@/features/portal/components/duplicate-queue-section";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Transfer portal"
        eyebrowHref="/portal"
        title="Possible duplicates"
      >
        Players added in the last 90 days whose first and last names both match
        another player's (allowing a typo or a short form like Cam for Cameron),
        who play a sport in common, and who share a high school, hometown, class
        or college. A different high school, hometown, or a class more than a
        year apart rules a pair out. Nothing here is certain: compare them, then
        merge or mark them as different people.
      </PageHeader>
      <Suspense fallback={<DuplicateQueueSectionSkeleton />}>
        <DuplicateQueueSection />
      </Suspense>
    </div>
  );
}
