import { auth } from "@redshirt-sports/auth/server";
import {
  countUnreadNotifications,
  listLeaguesForUser,
} from "@redshirt-sports/db/fantasy";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { CreateLeagueForm, JoinLeagueForm } from "@/components/fantasy/forms";
import { LEAGUE_STATUS_LABELS } from "@/lib/fantasy";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "FCS Fantasy Football",
  description: "Season-long fantasy football leagues with only FCS players.",
  robots: noIndexRobots,
};

export default function FantasyPage() {
  return (
    <div className="container flex flex-col gap-10 pt-12 pb-16">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
            FCS Fantasy Football
          </h1>
          <Suspense fallback={<NotificationsLinkSkeleton />}>
            <NotificationsLink />
          </Suspense>
        </div>
        <p className="text-muted-foreground text-lg">
          Season-long leagues where every player is from the FCS. Start a league
          and send your friends the invite code, or join one you were sent.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="bg-card flex flex-col gap-4 rounded-xl border p-6">
          <h2 className="text-xl font-semibold">Start a league</h2>
          <CreateLeagueForm />
        </section>
        <section className="bg-card flex flex-col gap-4 rounded-xl border p-6">
          <h2 className="text-xl font-semibold">Join a league</h2>
          <JoinLeagueForm />
        </section>
      </div>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Your leagues</h2>
        <Suspense fallback={<MyLeaguesSkeleton />}>
          <MyLeagues />
        </Suspense>
      </section>
    </div>
  );
}

const linkClass =
  "inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium";

/** The same box as the link, so nothing moves when the count arrives. */
export function NotificationsLinkSkeleton() {
  return <Skeleton aria-busy="true" className="h-9 w-32 rounded-md" />;
}

export async function NotificationsLink() {
  await connection();
  const { userId } = await auth.protect();
  const unread = await countUnreadNotifications(userId);
  return (
    <Link
      href="/fantasy/notifications"
      className={`${linkClass} hover:bg-muted`}
    >
      Notifications
      {unread > 0 ? (
        <span className="bg-primary text-primary-foreground rounded-full px-2 text-xs tabular-nums">
          {unread}
          <span className="sr-only"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}

/** One row tall, like the empty state and a single league. */
export function MyLeaguesSkeleton() {
  return (
    <ul aria-busy="true" className="flex flex-col gap-3">
      <li>
        <Skeleton className="h-18 w-full rounded-xl" />
      </li>
    </ul>
  );
}

export async function MyLeagues() {
  await connection();
  const { userId } = await auth.protect();
  const leagues = await listLeaguesForUser(userId);
  if (leagues.length === 0) {
    return (
      <ul className="flex flex-col gap-3">
        <li className="text-muted-foreground flex h-18 items-center rounded-xl border border-dashed px-5">
          You're not in a league yet.
        </li>
      </ul>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {leagues.map((league) => (
        <li key={league.id}>
          <Link
            href={`/fantasy/leagues/${league.id}`}
            className="bg-card hover:bg-muted/50 flex h-18 items-center justify-between gap-4 rounded-xl border px-5 transition-colors"
          >
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-semibold">{league.name}</span>
              <span className="text-muted-foreground truncate text-sm">
                {league.teamName}
                {league.isCommissioner ? " · Commissioner" : ""}
              </span>
            </span>
            <span className="text-muted-foreground shrink-0 text-sm">
              {LEAGUE_STATUS_LABELS[league.status] ?? league.status} ·{" "}
              {league.teams} teams
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
