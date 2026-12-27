import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { PublishRankingsDesk } from "@/features/rankings/components/publish-rankings-desk";
import { getPublishRankingsBootstrap } from "@/features/rankings/rankings-queries";

/** The publish desk for every poll. */
export async function RankingsSection() {
  const { polls } = await getPublishRankingsBootstrap();
  return <PublishRankingsDesk polls={polls} />;
}

export function RankingsSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
