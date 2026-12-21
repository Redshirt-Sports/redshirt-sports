import type { Metadata } from "next";
import { Suspense } from "react";

import {
  Players,
  PlayersSkeleton,
} from "@/features/fantasy/components/players";
import { oneParam } from "@/features/fantasy/fantasy-format";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Free agents",
  robots: noIndexRobots,
};

export default function PlayersPage({
  params,
  searchParams,
}: PageProps<"/fantasy/leagues/[leagueId]/players">) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<PlayersSkeleton />}>
        {Promise.all([params, searchParams]).then(
          ([{ leagueId }, { q, pos }]) => (
            <Players leagueId={leagueId} q={oneParam(q)} pos={oneParam(pos)} />
          ),
        )}
      </Suspense>
    </div>
  );
}
