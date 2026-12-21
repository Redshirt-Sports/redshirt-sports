import type { Metadata } from "next";
import { Suspense } from "react";

import { Team, TeamSkeleton } from "@/features/fantasy/components/team";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Fantasy team",
  robots: noIndexRobots,
};

export default function TeamPage({
  params,
}: PageProps<"/fantasy/leagues/[leagueId]/teams/[teamId]">) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<TeamSkeleton />}>
        {params.then(({ leagueId, teamId }) => (
          <Team leagueId={leagueId} teamId={teamId} />
        ))}
      </Suspense>
    </div>
  );
}
