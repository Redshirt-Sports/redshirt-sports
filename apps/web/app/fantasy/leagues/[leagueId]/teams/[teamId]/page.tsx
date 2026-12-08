import { auth } from "@redshirt-sports/auth/server";
import {
  getLeagueForMember,
  getTeamRoster,
  type TeamRosterView,
} from "@redshirt-sports/db/fantasy";
import { Input } from "@redshirt-sports/ui/components/input";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { addDropAction, proposeTradeAction } from "@/actions/fantasy-season";
import { ActionForm } from "@/components/fantasy/actions";
import { LeagueNav } from "@/components/fantasy/league-nav";
import { SchoolLogo } from "@/components/fantasy/school-logo";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Fantasy team",
  robots: noIndexRobots,
};

const UUID = /^[0-9a-f-]{36}$/i;

type Params = Promise<{ leagueId: string; teamId: string }>;

export default function TeamPage({ params }: { params: Params }) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<TeamSkeleton />}>
        <Team params={params} />
      </Suspense>
    </div>
  );
}

export function TeamSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-9 w-2/3 sm:h-10 md:h-12" />
        <Skeleton className="h-9 w-full" />
      </div>
      <Skeleton className="h-96 w-full rounded-lg" />
    </div>
  );
}

function TradePicker({
  legend,
  name,
  roster,
}: {
  legend: string;
  name: "give" | "get";
  roster: TeamRosterView;
}) {
  return (
    <fieldset className="flex min-w-56 flex-1 flex-col gap-2 rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium">{legend}</legend>
      {roster.players.map((player) => (
        <label
          key={player.athleteId}
          className="flex items-center gap-2 text-sm"
        >
          <input type="checkbox" name={name} value={player.athleteId} />
          {player.name}{" "}
          <span className="text-muted-foreground">{player.position}</span>
        </label>
      ))}
    </fieldset>
  );
}

export async function Team({ params }: { params: Params }) {
  await connection();
  const { leagueId, teamId } = await params;
  const { userId } = await auth.protect();
  if (!UUID.test(leagueId) || !UUID.test(teamId)) notFound();
  const league = await getLeagueForMember({ leagueId, userId });
  const team = league
    ? await getTeamRoster({ leagueId, teamId, userId })
    : null;
  if (!league || !team) notFound();
  const inSeason = league.status === "in_season";
  const mine =
    inSeason && !team.isMine
      ? await getTeamRoster({ leagueId, teamId: league.myTeamId, userId })
      : null;

  return (
    <>
      <header className="flex flex-col gap-4">
        <Link
          href={`/fantasy/leagues/${leagueId}`}
          className="text-muted-foreground text-sm hover:underline"
        >
          ← {league.name}
        </Link>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
          {team.name}
        </h1>
        <LeagueNav leagueId={leagueId} current="overview" />
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Roster</h2>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="w-20 px-3 py-2 font-medium">Slot</th>
                <th className="px-3 py-2 font-medium">Player</th>
                <th className="px-3 py-2 text-right font-medium">Season pts</th>
                {team.isMine && inSeason ? (
                  <th className="px-3 py-2 font-medium">
                    <span className="sr-only">Drop</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {team.players.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="text-muted-foreground px-3 py-6 text-center"
                  >
                    No players yet. Rosters fill at the draft.
                  </td>
                </tr>
              ) : (
                team.players.map((player) => (
                  <tr key={player.athleteId} className="border-t">
                    <td className="text-muted-foreground px-3 py-2">
                      {player.slot === "BENCH" ? "Bench" : player.slot}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-3">
                        <SchoolLogo
                          logo={player.schoolLogo}
                          logoDark={player.schoolLogoDark}
                          school={player.school}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="font-medium">{player.name}</div>
                          <div className="text-muted-foreground text-xs">
                            {player.position}
                            {player.school ? ` · ${player.school}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {player.seasonPoints.toFixed(1)}
                    </td>
                    {team.isMine && inSeason ? (
                      <td className="px-3 py-2">
                        <ActionForm
                          action={addDropAction}
                          fields={{ leagueId, dropAthleteId: player.athleteId }}
                          label="Drop"
                          pendingLabel="Dropping…"
                          variant="outline"
                          className="items-end"
                        />
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {mine ? (
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-2xl font-semibold">Offer a trade</h2>
            <p className="text-muted-foreground text-sm">
              Pick at least one player from each side. It goes through when{" "}
              {team.name} accepts, if both rosters still have room.
            </p>
          </div>
          <ActionForm
            action={proposeTradeAction}
            fields={{ leagueId, recipientTeamId: team.teamId }}
            label="Send offer"
            pendingLabel="Sending…"
            size="default"
          >
            <div className="flex w-full flex-col gap-4">
              <div className="flex flex-wrap gap-4">
                <TradePicker legend="You give" name="give" roster={mine} />
                <TradePicker legend="You get" name="get" roster={team} />
              </div>
              <Input
                name="message"
                maxLength={280}
                placeholder="Add a note (optional)"
                aria-label="Note"
              />
            </div>
          </ActionForm>
        </section>
      ) : null}
    </>
  );
}
