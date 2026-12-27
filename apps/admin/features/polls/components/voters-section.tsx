import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { VotingPanels } from "@/features/polls/components/voting-panels";
import { getVotersPageData } from "@/features/polls/polls-queries";

/** Who votes in which poll. */
export async function VotersSection() {
  const { polls, users, assignmentsByPollId } = await getVotersPageData();
  return (
    <VotingPanels
      polls={polls}
      users={users}
      assignmentsByPollId={assignmentsByPollId}
    />
  );
}

export function VotersSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-[32rem] w-full rounded-xl" />
    </div>
  );
}
