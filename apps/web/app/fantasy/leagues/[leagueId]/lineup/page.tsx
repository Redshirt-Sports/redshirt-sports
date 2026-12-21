import type { Metadata } from "next";
import { Suspense } from "react";

import { Lineup, LineupSkeleton } from "@/features/fantasy/components/lineup";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Your lineup",
  robots: noIndexRobots,
};

export default function LineupPage({
  params,
  searchParams,
}: PageProps<"/fantasy/leagues/[leagueId]/lineup">) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<LineupSkeleton />}>
        {Promise.all([params, searchParams]).then(
          ([{ leagueId }, { week }]) => (
            <Lineup
              leagueId={leagueId}
              week={typeof week === "string" ? week : undefined}
            />
          ),
        )}
      </Suspense>
    </div>
  );
}
