import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  StaffSection,
  StaffSectionSkeleton,
} from "@/features/staff/components/staff-section";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Staff">
        Who can use the admin, and which parts. Voting is separate: manage
        voters on Voting panels.
      </PageHeader>
      <Suspense fallback={<StaffSectionSkeleton />}>
        <StaffSection />
      </Suspense>
    </div>
  );
}
