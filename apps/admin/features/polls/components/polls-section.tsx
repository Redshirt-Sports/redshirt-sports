import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { PollsManager } from "@/features/polls/components/polls-manager";
import { getPollsManagerData } from "@/features/polls/polls-queries";

/** Every poll, editable. */
export async function PollsSection() {
  const { polls, sports } = await getPollsManagerData();
  return <PollsManager polls={polls} sports={sports} />;
}

export function PollsSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
