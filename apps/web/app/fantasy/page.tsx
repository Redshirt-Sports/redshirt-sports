import type { Metadata } from "next";
import { Suspense } from "react";

import {
  CreateLeagueForm,
  JoinLeagueForm,
} from "@/features/fantasy/components/forms";
import {
  MyLeagues,
  MyLeaguesSkeleton,
} from "@/features/fantasy/components/my-leagues";
import {
  NotificationsLink,
  NotificationsLinkSkeleton,
} from "@/features/fantasy/components/notifications-link";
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
