import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  SchoolIdsSection,
  SchoolIdsSectionSkeleton,
} from "@/features/school-ids/components/school-ids-section";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader eyebrow="Data providers" title="Team IDs">
        Schools with no team id, with suggested matches from the provider's
        football (every division) and Division I basketball team lists. Confirm
        a suggestion, or paste a team id from the provider's team page URL.
        Existing ids are never changed here. For lower-division basketball-only
        schools, run <code>pnpm team-ids --full</code> from{" "}
        <code>packages/db</code>.
      </PageHeader>
      <Suspense fallback={<SchoolIdsSectionSkeleton />}>
        <SchoolIdsSection />
      </Suspense>
    </div>
  );
}
