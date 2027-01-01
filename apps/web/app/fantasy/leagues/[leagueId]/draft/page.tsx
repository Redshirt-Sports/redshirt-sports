import type { Metadata } from "next";
import { Suspense } from "react";

import { Draft, DraftSkeleton } from "@/features/fantasy/components/draft";
import { oneParam } from "@/features/fantasy/fantasy-format";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Draft room",
  robots: noIndexRobots,
};

export default function DraftPage({
  params,
  searchParams,
}: PageProps<"/fantasy/leagues/[leagueId]/draft">) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<DraftSkeleton />}>
        {Promise.all([params, searchParams]).then(
          ([{ leagueId }, { q, pos }]) => (
            <Draft leagueId={leagueId} q={oneParam(q)} pos={oneParam(pos)} />
          ),
        )}
      </Suspense>
    </div>
  );
}
