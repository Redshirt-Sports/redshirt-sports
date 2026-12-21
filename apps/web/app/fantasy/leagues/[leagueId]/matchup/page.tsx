import type { Metadata } from "next";
import { Suspense } from "react";

import {
  Matchup,
  MatchupSkeleton,
} from "@/features/fantasy/components/matchup";
import { oneParam } from "@/features/fantasy/fantasy-format";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Matchup",
  robots: noIndexRobots,
};

export default function MatchupPage({
  params,
  searchParams,
}: PageProps<"/fantasy/leagues/[leagueId]/matchup">) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<MatchupSkeleton />}>
        {Promise.all([params, searchParams]).then(
          ([{ leagueId }, { week }]) => (
            <Matchup leagueId={leagueId} week={oneParam(week)} />
          ),
        )}
      </Suspense>
    </div>
  );
}
