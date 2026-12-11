import { auth } from "@redshirt-sports/auth/server";
import {
  getLeagueActivity,
  getLeagueForMember,
} from "@redshirt-sports/db/fantasy";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  cancelClaimAction,
  cancelTradeAction,
  respondTradeAction,
} from "@/actions/fantasy-season";
import { ActionForm } from "@/components/fantasy/actions";
import { LeagueNav } from "@/components/fantasy/league-nav";
import {
  CLAIM_REASONS,
  formatDateTime,
  TRANSACTION_LABELS,
} from "@/lib/fantasy";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "League activity",
  robots: noIndexRobots,
};

const UUID = /^[0-9a-f-]{36}$/i;

type Params = Promise<{ leagueId: string }>;

export default function ActivityPage({ params }: { params: Params }) {
  return (
    <div className="container flex flex-col gap-8 pt-12 pb-16">
      <Suspense fallback={<ActivitySkeleton />}>
        <Activity params={params} />
      </Suspense>
    </div>
  );
}

export function ActivitySkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-9 w-2/3 sm:h-10 md:h-12" />
        <Skeleton className="h-9 w-full" />
      </div>
      <Skeleton className="h-40 w-full rounded-lg" />
      <Skeleton className="h-80 w-full rounded-lg" />
    </div>
  );
}

const TRADE_STATUS: Record<string, string> = {
  pending: "Waiting for an answer",
  accepted: "Done",
  rejected: "Turned down",
  cancelled: "Withdrawn",
  failed: "Couldn't go through",
};

export async function Activity({ params }: { params: Params }) {
  await connection();
  const { leagueId } = await params;
  const { userId } = await auth.protect();
  if (!UUID.test(leagueId)) notFound();
  const [league, activity] = await Promise.all([
    getLeagueForMember({ leagueId, userId }),
    getLeagueActivity({ leagueId, userId }),
  ]);
  if (!league || !activity) notFound();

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
        <LeagueNav leagueId={leagueId} current="activity" />
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Your trades</h2>
        {activity.trades.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No offers yet. Open another team from the standings to offer one.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {activity.trades.map((trade) => {
              const incoming = trade.recipientTeamId === activity.myTeamId;
              const side = (teamId: string) =>
                trade.items
                  .filter((item) => item.fromTeamId === teamId)
                  .map((item) => item.name)
                  .join(", ");
              return (
                <li
                  key={trade.id}
                  className="flex flex-col gap-2 rounded-lg border p-4"
                >
                  <p className="text-sm">
                    <span className="font-medium">{trade.proposer}</span> sends{" "}
                    {side(trade.proposerTeamId)} to{" "}
                    <span className="font-medium">{trade.recipient}</span> for{" "}
                    {side(trade.recipientTeamId)}
                  </p>
                  {trade.message ? (
                    <p className="text-muted-foreground text-sm italic">
                      “{trade.message}”
                    </p>
                  ) : null}
                  <p className="text-muted-foreground text-xs">
                    {TRADE_STATUS[trade.status] ?? trade.status}
                  </p>
                  {trade.status === "pending" ? (
                    <div className="flex flex-wrap gap-2">
                      {incoming ? (
                        <>
                          <ActionForm
                            action={respondTradeAction}
                            fields={{ offerId: trade.id, accept: "true" }}
                            label="Accept"
                            pendingLabel="Accepting…"
                          />
                          <ActionForm
                            action={respondTradeAction}
                            fields={{ offerId: trade.id, accept: "false" }}
                            label="Turn down"
                            pendingLabel="Saving…"
                            variant="outline"
                          />
                        </>
                      ) : (
                        <ActionForm
                          action={cancelTradeAction}
                          fields={{ offerId: trade.id }}
                          label="Withdraw"
                          pendingLabel="Withdrawing…"
                          variant="outline"
                        />
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">Your waiver claims</h2>
        {activity.claims.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Claim a player on waivers from the Players tab.
          </p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {activity.claims.map((claim) => (
              <li
                key={claim.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <span>
                  Add <span className="font-medium">{claim.add}</span>
                  {claim.drop ? `, drop ${claim.drop}` : ""} ·{" "}
                  <span className="text-muted-foreground">
                    {claim.status === "pending"
                      ? "pending"
                      : claim.status === "won"
                        ? "won"
                        : `lost: ${CLAIM_REASONS[claim.reason ?? ""] ?? "it didn't go through"}`}
                  </span>
                </span>
                {claim.status === "pending" ? (
                  <ActionForm
                    action={cancelClaimAction}
                    fields={{ claimId: claim.id }}
                    label="Cancel"
                    pendingLabel="Cancelling…"
                    variant="outline"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-semibold">League moves</h2>
        {activity.transactions.length === 0 ? (
          <p className="text-muted-foreground text-sm">No moves yet.</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-lg border">
            {activity.transactions.map((move) => (
              <li
                key={move.id}
                className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm"
              >
                <span>
                  <span className="font-medium">{move.teamName}</span> ·{" "}
                  {TRANSACTION_LABELS[move.kind] ?? move.kind}
                  {move.added ? ` · +${move.added}` : ""}
                  {move.dropped ? ` · −${move.dropped}` : ""}
                </span>
                {move.createdAt ? (
                  <span className="text-muted-foreground text-xs">
                    {formatDateTime(move.createdAt)}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
