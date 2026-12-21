import { Badge } from "@redshirt-sports/ui/components/badge";
import { Button } from "@redshirt-sports/ui/components/button";
import { ArrowLeftIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import type { EntryKind } from "@/features/portal/components/entry-fields";
import { PlayerDesk } from "@/features/portal/components/player-desk";
import { PortalPushBar } from "@/features/portal/components/push-bar";
import { DESKS } from "@/features/portal/desks";
import { getPortalPlayerPage } from "@/features/portal/portal-queries";

/** One player's desk, under the transfer portal or high school recruiting. */
export async function PlayerDeskPage({
  kind,
  playerId,
}: {
  kind: EntryKind;
  /** The route segment, unparsed: anything but a positive id is a 404. */
  playerId: string;
}) {
  const desk = DESKS[kind];
  const id = Number(playerId);
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const page = await getPortalPlayerPage(id);
  if (!page) notFound();
  const { player } = page;
  if (player.mergedIntoId !== null)
    redirect(`${desk.base}/players/${player.mergedIntoId}`);

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        {/* Adding is a loop: back to the list, or straight to the next one. */}
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2"
            render={<Link href={desk.base} />}
          >
            <ArrowLeftIcon aria-hidden="true" />
            {desk.eyebrow} · All {desk.title.toLowerCase()}
          </Button>
          <Button size="sm" render={<Link href={`${desk.base}/new`} />}>
            <PlusIcon aria-hidden="true" />
            {desk.add}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">
            {player.firstName} {player.lastName}
            {player.suffix ? ` ${player.suffix}` : ""}
          </h1>
          {player.pendingSince ? (
            <Badge variant="outline">Not pushed</Badge>
          ) : null}
          {player.hiddenAt ? <Badge variant="destructive">Hidden</Badge> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-muted-foreground font-mono text-xs">
            /players/{player.slug}-{player.id}
          </p>
          {kind === "transfer" ? (
            <Link
              href={`/portal/duplicates/compare?a=${player.id}`}
              className="text-muted-foreground text-xs hover:underline"
            >
              Merge with another player…
            </Link>
          ) : null}
        </div>
      </div>
      <PortalPushBar pending={page.pending} />
      {/* Keyed on the data so every save resets the forms to what was saved. */}
      <PlayerDesk key={JSON.stringify(player)} page={page} />
    </div>
  );
}

export function PlayerDeskPageSkeleton() {
  return (
    <div className="flex flex-col gap-6 p-6" aria-busy="true">
      <div className="bg-muted h-9 w-64 max-w-full animate-pulse rounded" />
      <div className="bg-muted h-14 w-full animate-pulse rounded-lg" />
      <div className="bg-muted h-96 w-full animate-pulse rounded-xl" />
    </div>
  );
}
