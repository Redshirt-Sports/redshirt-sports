import { auth } from "@redshirt-sports/auth/server";
import {
  getLeagueForMember,
  getMatchup,
  type MatchupSide,
} from "@redshirt-sports/db/fantasy";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import { cn } from "@redshirt-sports/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LeagueNav } from "@/components/fantasy/league-nav";
import { SchoolLogo } from "@/components/fantasy/school-logo";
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

function Side({ side, winning }: { side: MatchupSide; winning: boolean }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="truncate text-xl font-semibold">
          {side.seed ? (
            <span className="text-muted-foreground mr-1 text-sm">
              #{side.seed}
            </span>
          ) : null}
          {side.name}
        </h2>
        <p
          className={cn(
            "text-3xl font-bold tabular-nums",
            !winning && "text-muted-foreground",
          )}
        >
          {side.points.toFixed(1)}
        </p>
      </div>
      <ul className="flex flex-col divide-y text-sm">
        {side.starters.map((player) => (
          <li
            key={player.athleteId}
            className="flex items-center justify-between gap-2 py-2"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="text-muted-foreground w-10 shrink-0">
                {player.slot}
              </span>
              <SchoolLogo
                logo={player.schoolLogo}
                logoDark={player.schoolLogoDark}
                school={player.school}
                size="md"
              />
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {player.name}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  {player.position}
                  {player.school ? ` · ${player.school}` : ""}
                </span>
              </span>
            </span>
            <span className="tabular-nums">
              {player.points === null ? "–" : player.points.toFixed(1)}
            </span>
          </li>
        ))}
      </ul>
    </section>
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
  const matchup = await getMatchup({
    leagueId,
    userId,
    weekNumber,
    now: new Date(),
  });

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
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Side
              side={matchup.home}
              winning={
                !matchup.away || matchup.home.points >= matchup.away.points
              }
            />
            {matchup.away ? (
              <Side
                side={matchup.away}
                winning={matchup.away.points >= matchup.home.points}
              />
            ) : (
              <p className="text-muted-foreground rounded-lg border p-6">
                {matchup.isPlayoff
                  ? "A first-round bye."
                  : "A bye week: no opponent."}
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
}
