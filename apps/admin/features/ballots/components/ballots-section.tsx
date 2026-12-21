import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { getBallotPolls } from "@/features/ballots/ballots-queries";
import { BallotAudit } from "@/features/ballots/components/ballot-audit";

/** Every voter's ballot, one poll and week at a time. */
export async function BallotsSection() {
  const polls = await getBallotPolls();
  return <BallotAudit polls={polls} />;
}

export function BallotsSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
