import type { Metadata } from "next";
import { Suspense } from "react";

import { League, LeagueSkeleton } from "@/features/fantasy/components/league";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Fantasy league",
  robots: noIndexRobots,
};

export default function LeaguePage({
  params,
}: PageProps<"/fantasy/leagues/[leagueId]">) {
  return (
    <div className="container flex flex-col gap-10 pt-12 pb-16">
      <Suspense fallback={<LeagueSkeleton />}>
        {params.then(({ leagueId }) => (
          <League leagueId={leagueId} />
        ))}
      </Suspense>
    </div>
  );
}
