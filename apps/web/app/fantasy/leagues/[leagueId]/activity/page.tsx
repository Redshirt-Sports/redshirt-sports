import type { Metadata } from "next";
import { Suspense } from "react";

import {
  Activity,
  ActivitySkeleton,
} from "@/features/fantasy/components/activity";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "League activity",
  robots: noIndexRobots,
};

export default function ActivityPage({
  params,
}: PageProps<"/fantasy/leagues/[leagueId]/activity">) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<ActivitySkeleton />}>
        {params.then(({ leagueId }) => (
          <Activity leagueId={leagueId} />
        ))}
      </Suspense>
    </div>
  );
}
