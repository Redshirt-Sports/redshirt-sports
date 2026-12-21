import { Suspense } from "react";

import { AddHighSchoolForm } from "@/features/high-schools/components/add-high-school-form";
import {
  HighSchoolFilters,
  HighSchoolFiltersSkeleton,
} from "@/features/high-schools/components/high-school-filters";
import {
  HighSchoolTable,
  HighSchoolTableSkeleton,
} from "@/features/high-schools/components/high-school-table";
import { HighSchoolsHeader } from "@/features/high-schools/components/high-schools-header";
import { parseHighSchoolFilters } from "@/features/high-schools/high-schools-filters";
import {
  PortalPushStatus,
  PortalPushStatusSkeleton,
} from "@/features/portal/components/push-status";

export default function Page({
  searchParams,
}: PageProps<"/recruiting/high-schools">) {
  return (
    <div className="flex flex-col gap-6 p-6">
      <HighSchoolsHeader kind="high_school" view="list" />
      <Suspense fallback={<PortalPushStatusSkeleton />}>
        <PortalPushStatus />
      </Suspense>
      <AddHighSchoolForm />
      <Suspense fallback={<HighSchoolFiltersSkeleton />}>
        <HighSchoolFilters />
      </Suspense>
      <Suspense fallback={<HighSchoolTableSkeleton />}>
        {searchParams.then((raw) => (
          <HighSchoolTable
            filters={parseHighSchoolFilters(raw)}
            base="/recruiting"
          />
        ))}
      </Suspense>
    </div>
  );
}
