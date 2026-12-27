import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  PollsSection,
  PollsSectionSkeleton,
} from "@/features/polls/components/polls-section";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader eyebrow="Top 25" title="Polls">
        Create and activate Top 25 panels (FBS, FCS, D2, D3, basketball scopes).
        Slug is the vote URL segment.
      </PageHeader>
      <Suspense fallback={<PollsSectionSkeleton />}>
        <PollsSection />
      </Suspense>
    </div>
  );
}
