import { Suspense } from "react";

import {
  HighSchoolDuplicates,
  HighSchoolDuplicatesSkeleton,
} from "@/features/high-schools/components/high-school-duplicates";
import { HighSchoolsHeader } from "@/features/high-schools/components/high-schools-header";
import {
  PortalPushStatus,
  PortalPushStatusSkeleton,
} from "@/features/portal/components/push-status";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <HighSchoolsHeader kind="high_school" view="duplicates" />
      <Suspense fallback={<PortalPushStatusSkeleton />}>
        <PortalPushStatus />
      </Suspense>
      <Suspense fallback={<HighSchoolDuplicatesSkeleton />}>
        <HighSchoolDuplicates base="/recruiting" />
      </Suspense>
    </div>
  );
}
