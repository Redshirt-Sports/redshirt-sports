import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { StaffManager } from "@/features/staff/components/staff-manager";
import { getStaff } from "@/features/staff/staff-queries";

/** Who can use the admin, and which parts. */
export async function StaffSection() {
  const { me, staff } = await getStaff();
  return <StaffManager me={me} staff={staff} />;
}

export function StaffSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
