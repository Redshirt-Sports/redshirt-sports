import { auth } from "@redshirt-sports/auth/server";
import {
  getLeagueForMember,
  getLeagueSchedule,
} from "@redshirt-sports/db/fantasy";
import { computeStandings } from "@redshirt-sports/fantasy/schedule";
import { buttonVariants } from "@redshirt-sports/ui/components/button";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { LockLeagueForm } from "@/components/fantasy/forms";
import { LeagueNav } from "@/components/fantasy/league-nav";
import { LEAGUE_STATUS_LABELS, SCORING_LABELS } from "@/lib/fantasy";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Fantasy league",
  robots: noIndexRobots,
};

const UUID = /^[0-9a-f-]{36}$/i;

type Params = Promise<{ leagueId: string }>;

export default function LeaguePage({ params }: { params: Params }) {
  return (
    <div className="container flex flex-col gap-10 pt-12 pb-16">
      <Suspense fallback={<LeagueSkeleton />}>
        <League params={params} />
      </Suspense>
    </div>
  );
}

export function LeagueSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-9 w-2/3 sm:h-10 md:h-12" />
        <Skeleton className="h-7 w-80 max-w-full" />
      </div>
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  );
}

export async function League({ params }: { params: Params }) {
  await connection();
  const { leagueId } = await params;
  const { userId } = await auth.protect();
  if (!UUID.test(leagueId)) notFound();
  const league = await getLeagueForMember({ leagueId, userId });
  if (!league) notFound();
  const schedule =
    league.status === "setup" ? [] : await getLeagueSchedule(league.id);

  const names = new Map(league.teams.map((team) => [team.id, team.name]));
  const teamName = (id: string) => names.get(id);
  const standings = computeStandings(
    league.teams.map((team) => team.id),
    schedule.flatMap((game) =>
      game.isFinal
        ? [
            {
              home: game.homeTeamId,
              away: game.awayTeamId,
              homePoints: game.homePoints ?? 0,
              awayPoints: game.awayPoints ?? 0,
            },
          ]
        : [],
    ),
  );
  const weeks = [...new Set(schedule.map((game) => game.week))];
  const settings = league.settings;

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
        <p className="text-muted-foreground text-lg">
          {LEAGUE_STATUS_LABELS[league.status] ?? league.status} ·{" "}
          {league.teams.length} of {settings.teamCount} teams ·{" "}
          {SCORING_LABELS[settings.scoringPreset]} ·{" "}
          {settings.playoffTeams === 0
            ? "No playoffs"
            : `${settings.playoffTeams}-team playoff`}
        </p>
        {league.status === "drafting" ? (
          <Link
            href={`/fantasy/leagues/${league.id}/draft`}
            className={buttonVariants({ className: "self-start" })}
          >
            Go to the draft room
          </Link>
        ) : null}
        {league.status !== "setup" ? (
          <LeagueNav leagueId={league.id} current="overview" />
        ) : null}
      </header>

      {league.status === "setup" ? (
        <section className="bg-card flex flex-col gap-4 rounded-xl border p-6">
          <h2 className="text-xl font-semibold">Invite your league</h2>
          <p className="text-muted-foreground">
            Send this code to the people you want in. They join from the fantasy
            home page.
          </p>
          <p className="font-mono text-3xl font-bold tracking-[0.3em]">
            {league.inviteCode}
          </p>
          {league.isCommissioner ? (
            <div className="flex flex-col gap-2 border-t pt-4">
              <p className="text-muted-foreground text-sm">
                When everyone is in, close sign-ups. That draws the draft order
                and sets the schedule. A league needs at least 4 teams.
              </p>
              <LockLeagueForm
                leagueId={league.id}
                disabled={league.teams.length < 4}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">
          {schedule.length > 0 ? "Standings" : "Teams"}
        </h2>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="w-12 px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Team</th>
                <th className="px-3 py-2 text-right font-medium">W-L-T</th>
                <th className="px-3 py-2 text-right font-medium">PF</th>
                <th className="px-3 py-2 text-right font-medium">PA</th>
              </tr>
            </thead>
            <tbody>
              {standings.map((row, index) => (
                <tr
                  key={row.teamId}
                  className={
                    row.teamId === league.myTeamId
                      ? "bg-muted/40 border-t font-medium"
                      : "border-t"
                  }
                >
                  <td className="px-3 py-2 tabular-nums">{index + 1}</td>
                  <td className="px-3 py-2">
                    <Link
                      href={`/fantasy/leagues/${league.id}/teams/${row.teamId}`}
                      className="hover:underline"
                    >
                      {teamName(row.teamId)}
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {row.wins}-{row.losses}-{row.ties}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {row.pointsFor.toFixed(1)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {row.pointsAgainst.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {weeks.length > 0 ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-2xl font-semibold">Schedule</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {weeks.map((week) => (
              <div key={week} className="rounded-lg border p-4">
                <h3 className="mb-2 font-semibold">Week {week}</h3>
                <ul className="flex flex-col gap-1 text-sm">
                  {schedule
                    .filter((game) => game.week === week)
                    .map((game) => (
                      <li
                        key={game.homeTeamId}
                        className="flex justify-between gap-2"
                      >
                        <span className="truncate">
                          {teamName(game.homeTeamId)}
                          {game.awayTeamId
                            ? ` vs ${teamName(game.awayTeamId)}`
                            : " (bye)"}
                        </span>
                        {game.isFinal && game.awayTeamId ? (
                          <span className="text-muted-foreground shrink-0 tabular-nums">
                            {(game.homePoints ?? 0).toFixed(1)}–
                            {(game.awayPoints ?? 0).toFixed(1)}
                          </span>
                        ) : null}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
