import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { SchoolIdsDesk } from "@/features/school-ids/components/school-ids-desk";
import { getSchoolIdReview } from "@/features/school-ids/school-ids-queries";

/** Schools with no team id, and suggested matches. */
export async function SchoolIdsSection() {
  const review = await getSchoolIdReview();
  return <SchoolIdsDesk review={review} />;
}

export function SchoolIdsSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
