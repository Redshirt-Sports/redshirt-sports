import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { PortalPushBar } from "@/features/portal/components/push-bar";
import { StagedList } from "@/features/portal/components/staged-list";
import { getStagedPortal } from "@/features/portal/portal-queries";

/** What's waiting to push, and the players staged for opening day. */
export async function StagedSection() {
  const { staged, pending } = await getStagedPortal();
  return (
    <>
      <PortalPushBar pending={pending} />
      <StagedList staged={staged} />
    </>
  );
}

export function StagedSectionSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only">Loading staged players</span>
      <Skeleton className="h-[58px] w-full rounded-lg" />
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
