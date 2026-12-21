import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  BallotsSection,
  BallotsSectionSkeleton,
} from "@/features/ballots/components/ballots-section";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader eyebrow="Top 25" title="Ballots">
        Every voter&apos;s ballot for the week, including before rankings are
        published. Read-only: if something looks wrong, tell the voter so they
        can fix their own ballot.
      </PageHeader>
      <Suspense fallback={<BallotsSectionSkeleton />}>
        <BallotsSection />
      </Suspense>
    </div>
  );
}
