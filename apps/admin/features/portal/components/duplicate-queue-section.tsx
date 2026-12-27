import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { DuplicateQueueList } from "@/features/portal/components/duplicates";
import { getDuplicateQueue } from "@/features/portal/portal-queries";

/** Likely duplicate players, each pair with a way to compare them. */
export async function DuplicateQueueSection() {
  const queue = await getDuplicateQueue();
  return <DuplicateQueueList queue={queue} />;
}

export function DuplicateQueueSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading possible duplicates</span>
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
