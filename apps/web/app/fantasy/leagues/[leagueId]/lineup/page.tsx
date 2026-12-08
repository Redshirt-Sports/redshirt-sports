import { auth } from "@redshirt-sports/auth/server";
import {
  currentOrNextWeek,
  getLeagueForMember,
  getLineup,
  loadFantasyWeeks,
} from "@redshirt-sports/db/fantasy";
import {
  canFillSlot,
  LINEUP_SLOTS,
  type LineupSlot,
} from "@redshirt-sports/fantasy/roster";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import { cn } from "@redshirt-sports/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LineupForm, type LineupRow } from "@/components/fantasy/forms";
import { LeagueNav } from "@/components/fantasy/league-nav";
import { formatKickoff, formatWeekRange } from "@/lib/fantasy";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Your lineup",
  robots: noIndexRobots,
};

const UUID = /^[0-9a-f-]{36}$/i;

type Params = Promise<{ leagueId: string }>;
type SearchParams = Promise<{ week?: string }>;

export default function LineupPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<LineupSkeleton />}>
        <Lineup params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

export function LineupSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-9 w-64 sm:h-10 md:h-12" />
        <Skeleton className="h-7 w-72 max-w-full" />
      </div>
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-96 w-full rounded-lg" />
    </div>
  );
}

/** Starters first, in slot order, then the bench. */
const SLOT_ORDER = new Map(LINEUP_SLOTS.map((slot, index) => [slot, index]));

export async function Lineup({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  await connection();
  const [{ leagueId }, { week: weekParam }] = await Promise.all([
    params,
    searchParams,
  ]);
  const { userId } = await auth.protect();
  if (!UUID.test(leagueId)) notFound();
  const league = await getLeagueForMember({ leagueId, userId });
  if (!league) notFound();

  const now = new Date();
  const allWeeks = await loadFantasyWeeks(league.seasonId);
  const weeks = allWeeks.filter(
    (week) => league.firstWeek == null || week.number >= league.firstWeek,
  );
  const week =
    weeks.find((w) => String(w.number) === weekParam) ??
    currentOrNextWeek(weeks, now) ??
    weeks.at(-1);

  const header = (
    <header className="flex flex-col gap-4">
      <Link
        href={`/fantasy/leagues/${league.id}`}
        className="text-muted-foreground text-sm hover:underline"
      >
        ← {league.name}
      </Link>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
        Your lineup
      </h1>
      <p className="text-muted-foreground text-lg">
        {week
          ? `Week ${week.number} · ${formatWeekRange(week.startsAt, week.endsAt)}`
          : "No fantasy weeks yet"}
      </p>
      <LeagueNav leagueId={league.id} current="lineup" />
    </header>
  );
  if (!week) return header;

  const lineup = await getLineup({
    teamId: league.myTeamId,
    userId,
    fantasyWeekId: week.id,
    now,
  });
  const rows: LineupRow[] = lineup
    .map((player) => ({
      athleteId: player.athleteId,
      name: player.name,
      position: player.position,
      school: player.school,
      schoolLogo: player.schoolLogo,
      schoolLogoDark: player.schoolLogoDark,
      slot: player.slot,
      slots: LINEUP_SLOTS.filter((slot: LineupSlot) =>
        canFillSlot(slot, player.position),
      ),
      matchup: player.game
        ? `${player.game.home ? "vs" : "at"} ${player.game.opponent} · ${formatKickoff(player.game.kickoffAt)}`
        : "No game",
      locked: player.locked,
      points: player.points,
    }))
    .sort(
      (a, b) =>
        SLOT_ORDER.get(a.slot as LineupSlot)! -
          SLOT_ORDER.get(b.slot as LineupSlot)! || a.name.localeCompare(b.name),
    );

  return (
    <>
      {header}
      <nav aria-label="Weeks" className="flex gap-1 overflow-x-auto pb-1">
        {weeks.map((w) => (
          <Link
            key={w.id}
            href={`/fantasy/leagues/${league.id}/lineup?week=${w.number}`}
            aria-current={w.id === week.id ? "page" : undefined}
            className={cn(
              "flex h-9 min-w-9 shrink-0 items-center justify-center rounded-md border px-2 text-sm tabular-nums",
              w.id === week.id
                ? "bg-primary text-primary-foreground border-primary"
                : "hover:bg-muted",
            )}
          >
            {w.number}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <p className="text-muted-foreground flex h-96 items-center justify-center rounded-lg border border-dashed px-6 text-center">
          Your roster fills up at the draft. Come back after it to set your
          lineup.
        </p>
      ) : (
        <LineupForm
          key={week.id}
          teamId={league.myTeamId}
          fantasyWeekId={week.id}
          rows={rows}
          editable={week.endsAt.getTime() > now.getTime()}
        />
      )}
    </>
  );
}
