import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { RatingsDesk } from "@/features/ratings/components/ratings-desk";
import { getRatingsBootstrap } from "@/features/ratings/ratings-queries";

/** Every ratings pool, its runs and its jobs. */
export async function RatingsSection() {
  const pools = await getRatingsBootstrap();
  return <RatingsDesk pools={pools} />;
}

export function RatingsSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
