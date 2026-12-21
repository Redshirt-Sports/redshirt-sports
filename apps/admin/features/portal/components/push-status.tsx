import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { PortalPushBar } from "@/features/portal/components/push-bar";
import { getPortalPending } from "@/features/portal/portal-queries";

/** What's waiting to push, and the button that pushes it. */
export async function PortalPushStatus() {
  const pending = await getPortalPending();
  return <PortalPushBar pending={pending} />;
}

export function PortalPushStatusSkeleton() {
  return <Skeleton aria-hidden="true" className="h-[58px] w-full rounded-lg" />;
}
