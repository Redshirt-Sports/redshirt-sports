import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  RankingsSection,
  RankingsSectionSkeleton,
} from "@/features/rankings/components/rankings-section";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader eyebrow="Top 25" title="Publish rankings">
        Ballots attach to the week just completed (not the ESPN week in
        progress). Saturday games → ballots through Monday 8:00 AM MST → publish
        when ready. Per-poll cutoffs (e.g. FCS playoffs) are manual — skip
        nudge/publish for weeks you are not running.
      </PageHeader>
      <Suspense fallback={<RankingsSectionSkeleton />}>
        <RankingsSection />
      </Suspense>
    </div>
  );
}
