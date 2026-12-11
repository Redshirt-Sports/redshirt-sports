import { auth } from "@redshirt-sports/auth/server";
import { getDraftRoom } from "@redshirt-sports/db/fantasy";
import { Button } from "@redshirt-sports/ui/components/button";
import { Input } from "@redshirt-sports/ui/components/input";
import { NativeSelect } from "@redshirt-sports/ui/components/native-select";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import { cn } from "@redshirt-sports/ui/lib/utils";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  autodraftAction,
  draftPickAction,
  queueAction,
} from "@/actions/fantasy-draft";
import {
  ActionForm,
  DraftClock,
  ScheduleDraftForm,
} from "@/components/fantasy/actions";
import { LeagueNav } from "@/components/fantasy/league-nav";
import { SchoolLogo } from "@/components/fantasy/school-logo";
import {
  FANTASY_POSITIONS,
  formatDateTime,
  positionParam,
  snakeOverall,
} from "@/lib/fantasy";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Draft room",
  robots: noIndexRobots,
};

const UUID = /^[0-9a-f-]{36}$/i;

type Params = Promise<{ leagueId: string }>;
type SearchParams = Promise<{ q?: string; pos?: string }>;

export default function DraftPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<DraftSkeleton />}>
        <Draft params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

export function DraftSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-9 w-2/3 sm:h-10 md:h-12" />
        <Skeleton className="h-9 w-full" />
      </div>
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-96 w-full rounded-lg" />
    </div>
  );
}

export async function Draft({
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
  const position = positionParam(pos);
  const room = await getDraftRoom({
    leagueId,
    userId,
    search: q?.slice(0, 60),
    position,
  });
  if (!room) notFound();

  const teamName = new Map(room.teams.map((team) => [team.id, team.name]));
  const mine = room.teams.find((team) => team.id === room.myTeamId)!;
  const live = room.status === "live";
  const myTurn = live && room.onClockTeamId === room.myTeamId;
  const picks = new Map(room.picks.map((pick) => [pick.overall, pick]));
  const queued = new Set(room.queue.map((row) => row.athleteId));
  const round = Math.ceil(room.currentPick / room.teams.length);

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
          {room.leagueName} draft
        </h1>
        <LeagueNav leagueId={leagueId} current="draft" />
      </header>

      <section className="bg-card flex flex-col gap-4 rounded-xl border p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-sm">
            {room.status === "scheduled"
              ? room.startsAt
                ? `Starts ${formatDateTime(room.startsAt)}`
                : "The commissioner hasn't set a draft time."
              : live
                ? `Round ${round}, pick ${room.currentPick} · ${room.pickSeconds} seconds a pick`
                : "The draft is over."}
          </p>
          <p className="text-xl font-semibold">
            {live
              ? myTurn
                ? "You're on the clock"
                : `${teamName.get(room.onClockTeamId!)} is on the clock`
              : room.status === "complete"
                ? "Rosters are set"
                : "Waiting to start"}
          </p>
        </div>
        <DraftClock
          leagueId={leagueId}
          status={room.status}
          currentPick={room.currentPick}
          deadline={room.pickDeadline?.toISOString() ?? null}
          startsAt={room.startsAt?.toISOString() ?? null}
        />
      </section>

      {room.status === "scheduled" && room.isCommissioner ? (
        <section className="flex flex-col gap-2 rounded-xl border p-6">
          <h2 className="text-xl font-semibold">Schedule the draft</h2>
          <p className="text-muted-foreground text-sm">
            Everyone drafts here at that time. A team that isn't here when its
            clock runs out gets the best player left and stays on autodraft.
          </p>
          <ScheduleDraftForm
            leagueId={leagueId}
            startsAt={room.startsAt?.toISOString() ?? null}
          />
        </section>
      ) : null}

      {room.status !== "complete" ? (
        <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
          <section className="flex flex-col gap-4">
            <h2 className="text-2xl font-semibold">Available</h2>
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
                    <th className="px-3 py-2 text-right font-medium">Pts</th>
                    <th className="px-3 py-2 font-medium">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {room.available.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="text-muted-foreground px-3 py-6 text-center"
                      >
                        No players match.
                      </td>
                    </tr>
                  ) : (
                    room.available.map((athlete) => (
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
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {athlete.points.toFixed(1)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-2">
                            <ActionForm
                              action={draftPickAction}
                              fields={{
                                leagueId,
                                athleteId: athlete.athleteId,
                              }}
                              label="Draft"
                              pendingLabel="Drafting…"
                              disabled={!myTurn}
                            />
                            <ActionForm
                              action={queueAction}
                              fields={{
                                leagueId,
                                athleteId: athlete.athleteId,
                                op: "add",
                              }}
                              label={
                                queued.has(athlete.athleteId)
                                  ? "Queued"
                                  : "Queue"
                              }
                              pendingLabel="Queueing…"
                              variant="outline"
                              disabled={queued.has(athlete.athleteId)}
                            />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <aside className="flex flex-col gap-6">
            <section className="flex flex-col gap-3 rounded-lg border p-4">
              <h2 className="text-lg font-semibold">Autodraft</h2>
              <p className="text-muted-foreground text-sm">
                {mine.autodraft
                  ? "On: your queue, then the best player you need, the moment you're up."
                  : "Off: you have the full clock for each pick."}
              </p>
              <ActionForm
                action={autodraftAction}
                fields={{ leagueId, on: mine.autodraft ? "false" : "true" }}
                label={
                  mine.autodraft ? "Turn off autodraft" : "Turn on autodraft"
                }
                pendingLabel="Saving…"
                variant="outline"
              />
            </section>
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">Your queue</h2>
              {room.queue.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Queue players to draft them in your order when autodraft picks
                  for you.
                </p>
              ) : (
                <ol className="flex flex-col divide-y rounded-lg border">
                  {room.queue.map((athlete, index) => (
                    <li
                      key={athlete.athleteId}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <span className="flex items-center gap-2">
                        <span className="text-muted-foreground tabular-nums">
                          {index + 1}.
                        </span>
                        <SchoolLogo
                          logo={athlete.schoolLogo}
                          logoDark={athlete.schoolLogoDark}
                          school={athlete.school}
                        />
                        {athlete.name}
                        <span className="text-muted-foreground">
                          {athlete.position}
                        </span>
                      </span>
                      <span className="flex gap-1">
                        {(
                          [
                            ["up", "Up"],
                            ["down", "Down"],
                            ["remove", "Remove"],
                          ] as const
                        ).map(([op, label]) => (
                          <ActionForm
                            key={op}
                            action={queueAction}
                            fields={{
                              leagueId,
                              athleteId: athlete.athleteId,
                              op,
                            }}
                            label={label}
                            pendingLabel="…"
                            variant="ghost"
                          />
                        ))}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </aside>
        </div>
      ) : null}

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Board</h2>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[40rem] table-fixed text-xs">
            <thead className="bg-muted/50">
              <tr>
                <th className="w-12 px-2 py-2 text-left font-medium">Rd</th>
                {room.teams.map((team) => (
                  <th
                    key={team.id}
                    className={cn(
                      "truncate px-2 py-2 text-left font-medium",
                      team.id === room.myTeamId && "text-primary",
                    )}
                  >
                    {team.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: room.rounds }, (_, index) => index + 1).map(
                (boardRound) => (
                  <tr key={boardRound} className="border-t">
                    <td className="px-2 py-2 tabular-nums">{boardRound}</td>
                    {room.teams.map((team, teamIndex) => {
                      const overall = snakeOverall(
                        boardRound,
                        teamIndex,
                        room.teams.length,
                      );
                      const pick = picks.get(overall);
                      return (
                        <td
                          key={team.id}
                          className={cn(
                            "h-12 truncate px-2 py-1 align-top",
                            live &&
                              overall === room.currentPick &&
                              "bg-primary/10",
                          )}
                        >
                          {pick ? (
                            <div className="flex items-center gap-1.5">
                              <SchoolLogo
                                logo={pick.schoolLogo}
                                logoDark={pick.schoolLogoDark}
                                school={pick.school}
                              />
                              <div className="min-w-0">
                                <div className="truncate font-medium">
                                  {pick.name}
                                </div>
                                <div className="text-muted-foreground">
                                  {pick.position}
                                  {pick.isAuto ? " · auto" : ""}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground tabular-nums">
                              {overall}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
