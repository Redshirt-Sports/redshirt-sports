import { auth } from "@redshirt-sports/auth/server";
import { listLeaguesForUser } from "@redshirt-sports/db/fantasy";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import Link from "next/link";
import { connection } from "next/server";

import { LEAGUE_STATUS_LABELS } from "@/features/fantasy/fantasy-format";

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
