import { auth } from "@redshirt-sports/auth/server";
import { getLeagueForMember, getMatchup } from "@redshirt-sports/db/fantasy";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import { cn } from "@redshirt-sports/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LeagueNav } from "@/components/fantasy/league-nav";
import { LiveMatchup } from "@/components/fantasy/live-matchup";
import { formatWeekRange } from "@/lib/fantasy";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Matchup",
  robots: noIndexRobots,
};

const UUID = /^[0-9a-f-]{36}$/i;

type Params = Promise<{ leagueId: string }>;
type SearchParams = Promise<{ week?: string }>;

export default function MatchupPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<MatchupSkeleton />}>
        <Matchup params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

export function MatchupSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-9 w-2/3 sm:h-10 md:h-12" />
        <Skeleton className="h-9 w-full" />
      </div>
      <Skeleton className="h-8 w-full" />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Skeleton className="h-80 w-full rounded-lg" />
        <Skeleton className="h-80 w-full rounded-lg" />
      </div>
    </div>
  );
}

export async function Matchup({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  await connection();
  const { leagueId } = await params;
  const { week } = await searchParams;
  const { userId } = await auth.protect();
  if (!UUID.test(leagueId)) notFound();
  const league = await getLeagueForMember({ leagueId, userId });
  if (!league) notFound();
  const weekNumber = week && /^\d{1,2}$/.test(week) ? Number(week) : undefined;
  const now = new Date();
  const matchup = await getMatchup({ leagueId, userId, weekNumber, now });

  return (
    <>
      <header className="flex flex-col gap-4">
        <Link
          href="/fantasy"
          className="text-muted-foreground text-sm hover:underline"
        >
          ← Your leagues
        </Link>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
          {league.name}
        </h1>
        <LeagueNav leagueId={leagueId} current="matchup" />
      </header>

      {!matchup ? (
        <p className="text-muted-foreground rounded-lg border p-6">
          {weekNumber === undefined
            ? "You don't have a game scheduled yet."
            : "You don't play that week."}
        </p>
      ) : (
        <>
          <nav aria-label="Weeks" className="flex flex-wrap gap-2">
            {matchup.weeks.map(({ number }) => (
              <Link
                key={number}
                href={`/fantasy/leagues/${leagueId}/matchup?week=${number}`}
                aria-current={
                  number === matchup.week.number ? "page" : undefined
                }
                className={cn(
                  "rounded-md border px-3 py-1 text-sm tabular-nums",
                  number === matchup.week.number
                    ? "bg-primary text-primary-foreground border-primary"
                    : "hover:bg-muted",
                )}
              >
                {number}
              </Link>
            ))}
          </nav>
          <p className="text-muted-foreground">
            Week {matchup.week.number} ·{" "}
            {formatWeekRange(matchup.week.startsAt, matchup.week.endsAt)}
            {matchup.isPlayoff ? " · Playoffs" : ""}
            {matchup.isFinal ? " · Final" : ""}
          </p>
          <LiveMatchup
            home={matchup.home}
            away={matchup.away}
            isPlayoff={matchup.isPlayoff}
            live={
              !matchup.isFinal &&
              matchup.week.startsAt <= now &&
              now < matchup.week.endsAt
                ? {
                    url: `/api/fantasy-live/${matchup.week.id}/${matchup.preset}`,
                  }
                : null
            }
          />
        </>
      )}
    </>
  );
}
