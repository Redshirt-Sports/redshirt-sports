import { auth } from "@redshirt-sports/auth/server";
import {
  getLeagueForMember,
  getTeamRoster,
  listFreeAgents,
} from "@redshirt-sports/db/fantasy";
import { Button } from "@redshirt-sports/ui/components/button";
import { Input } from "@redshirt-sports/ui/components/input";
import { NativeSelect } from "@redshirt-sports/ui/components/native-select";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { addDropAction, claimAction } from "@/actions/fantasy-season";
import { ActionForm } from "@/components/fantasy/actions";
import { LeagueNav } from "@/components/fantasy/league-nav";
import { SchoolLogo } from "@/components/fantasy/school-logo";
import {
  FANTASY_POSITIONS,
  formatDateTime,
  positionParam,
} from "@/lib/fantasy";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Free agents",
  robots: noIndexRobots,
};

const UUID = /^[0-9a-f-]{36}$/i;

type Params = Promise<{ leagueId: string }>;
type SearchParams = Promise<{ q?: string; pos?: string }>;

export default function PlayersPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<PlayersSkeleton />}>
        <Players params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

export function PlayersSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-9 w-2/3 sm:h-10 md:h-12" />
        <Skeleton className="h-9 w-full" />
      </div>
      <Skeleton className="h-9 w-96 max-w-full" />
      <Skeleton className="h-96 w-full rounded-lg" />
    </div>
  );
}

export async function Players({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  await connection();
  const { leagueId } = await params;
  const { q, pos } = await searchParams;
  const { userId } = await auth.protect();
  if (!UUID.test(leagueId)) notFound();
  const league = await getLeagueForMember({ leagueId, userId });
  if (!league) notFound();
  const position = positionParam(pos);
  const open = league.status === "in_season";
  const [agents, roster] = open
    ? await Promise.all([
        listFreeAgents({ leagueId, userId, search: q?.slice(0, 60), position }),
        getTeamRoster({ leagueId, teamId: league.myTeamId, userId }),
      ])
    : [[], null];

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
        <LeagueNav leagueId={leagueId} current="players" />
      </header>

      {!open ? (
        <p className="text-muted-foreground rounded-lg border p-6">
          {league.status === "complete"
            ? "The season is over."
            : "Free agency opens when the draft is done."}
        </p>
      ) : (
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-2xl font-semibold">Free agents</h2>
            <p className="text-muted-foreground text-sm">
              Add anyone whose game hasn't started this week. A dropped player
              is on waivers until the week is scored; claims are settled in
              waiver priority order.
            </p>
          </div>
          <form className="flex flex-wrap gap-2" role="search">
            <Input
              name="q"
              defaultValue={q}
              placeholder="Player or school"
              aria-label="Search players"
              className="w-56"
            />
            <NativeSelect
              name="pos"
              defaultValue={position ?? ""}
              aria-label="Position"
            >
              <option value="">All positions</option>
              {FANTASY_POSITIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </NativeSelect>
            <Button type="submit" variant="outline">
              Filter
            </Button>
          </form>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-3 py-2 font-medium">Player</th>
                  <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">
                    Season pts
                  </th>
                  <th className="px-3 py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {agents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="text-muted-foreground px-3 py-6 text-center"
                    >
                      No players match.
                    </td>
                  </tr>
                ) : (
                  agents.map((athlete) => {
                    const onWaivers = athlete.waiversClearAt !== null;
                    return (
                      <tr key={athlete.athleteId} className="border-t">
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-3">
                            <SchoolLogo
                              logo={athlete.schoolLogo}
                              logoDark={athlete.schoolLogoDark}
                              school={athlete.school}
                              size="md"
                            />
                            <div className="min-w-0">
                              <div className="font-medium">{athlete.name}</div>
                              <div className="text-muted-foreground text-xs">
                                {athlete.position}
                                {athlete.school ? ` · ${athlete.school}` : ""}
                                {athlete.waiversClearAt
                                  ? ` · waivers until ${formatDateTime(athlete.waiversClearAt)}`
                                  : ""}
                              </div>
                              {/* The points column is hidden on phones. */}
                              <div className="text-muted-foreground text-xs tabular-nums sm:hidden">
                                {athlete.points.toFixed(1)} pts
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">
                          {athlete.points.toFixed(1)}
                        </td>
                        <td className="px-3 py-2">
                          <ActionForm
                            action={onWaivers ? claimAction : addDropAction}
                            fields={{
                              leagueId,
                              addAthleteId: athlete.athleteId,
                            }}
                            label={onWaivers ? "Claim" : "Add"}
                            pendingLabel="Saving…"
                            className="items-end"
                          >
                            <NativeSelect
                              name="dropAthleteId"
                              aria-label={`Drop for ${athlete.name}`}
                              size="sm"
                              className="w-32 sm:w-48"
                              defaultValue=""
                            >
                              <option value="">No drop</option>
                              {roster?.players.map((player) => (
                                <option
                                  key={player.athleteId}
                                  value={player.athleteId}
                                >
                                  Drop {player.name} ({player.position})
                                </option>
                              ))}
                            </NativeSelect>
                          </ActionForm>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
