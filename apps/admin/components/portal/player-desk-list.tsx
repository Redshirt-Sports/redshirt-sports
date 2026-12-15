import { RECRUITMENT_STATUSES } from "@redshirt-sports/db/portal";
import { Badge } from "@redshirt-sports/ui/components/badge";
import { Button } from "@redshirt-sports/ui/components/button";
import Link from "next/link";
import { Suspense } from "react";

import { getPortalDesk } from "@/actions/portal";
import {
  type DeskFilterSelect,
  DeskFilters,
} from "@/components/portal/desk-filters";
import { DESKS } from "@/components/portal/desks";
import type { EntryKind } from "@/components/portal/entry-fields";
import { STATUS_LABELS } from "@/components/portal/labels";
import { ListPagination } from "@/components/portal/list-pagination";
import { PortalPushBar } from "@/components/portal/push-bar";

export type DeskSearchParams = Promise<
  Record<string, string | string[] | undefined>
>;

function DeskFallback() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="bg-muted h-9 w-64 max-w-full animate-pulse rounded" />
      <div className="bg-muted h-14 w-full animate-pulse rounded-lg" />
      <div className="bg-muted h-9 w-full animate-pulse rounded-md" />
      <div className="bg-muted h-80 w-full animate-pulse rounded-xl" />
    </div>
  );
}

/** The filter selects for a desk; sports come from the database. */
function deskSelects(
  kind: EntryKind,
  sports: ReadonlyArray<{ id: string; name: string }>,
): DeskFilterSelect[] {
  const thisYear = new Date().getFullYear();
  return [
    {
      param: "sport",
      label: "Sport",
      anyLabel: "All sports",
      options: sports.map((sport) => ({ value: sport.id, label: sport.name })),
      className: "w-48",
    },
    {
      param: "status",
      label: "Status",
      anyLabel: "Any status",
      options: RECRUITMENT_STATUSES.filter(
        // Staging is a transfer portal step.
        (status) => kind === "transfer" || status !== "announced",
      ).map((status) => ({
        value: status,
        label: STATUS_LABELS[status] ?? status,
      })),
    },
    {
      param: "cycle",
      label: kind === "transfer" ? "Cycle" : "Class",
      anyLabel: kind === "transfer" ? "Any cycle" : "Any class",
      options: Array.from({ length: 8 }, (_, index) => {
        const year = String(thisYear + 2 - index);
        return { value: year, label: year };
      }),
      className: "w-32",
    },
    {
      param: "pending",
      label: "Push state",
      anyLabel: "Any push state",
      options: [{ value: "1", label: "Not pushed" }],
      className: "w-44",
    },
    {
      param: "show",
      label: "Visibility",
      anyLabel: "Any visibility",
      options: [
        { value: "visible", label: "Shown on site" },
        { value: "hidden", label: "Hidden" },
      ],
      className: "w-44",
    },
  ];
}

async function DeskContent({
  kind,
  searchParams,
}: {
  kind: EntryKind;
  searchParams: DeskSearchParams;
}) {
  const desk = DESKS[kind];
  const params = await searchParams;
  const { pending, players, sports, total, filters, pageSize } =
    await getPortalDesk({ ...params, kind });
  const filtered =
    Boolean(filters.q) ||
    Boolean(filters.pending) ||
    [filters.sport, filters.status, filters.cycle, filters.show].some(
      (value) => value !== undefined,
    );

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase">
            {desk.eyebrow}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">
            {desk.title}
          </h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            {desk.blurb}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Submissions and merging live on the portal desk. */}
          {kind === "transfer" ? (
            <>
              <Button variant="outline" render={<Link href="/portal/staged" />}>
                Staged
              </Button>
              <Button variant="outline" render={<Link href="/portal/import" />}>
                Import CSV
              </Button>
              <Button
                variant="outline"
                render={<Link href="/portal/submissions" />}
              >
                Submissions
              </Button>
              <Button
                variant="outline"
                render={<Link href="/portal/duplicates" />}
              >
                Possible duplicates
              </Button>
            </>
          ) : null}
          <Button
            variant="outline"
            render={<Link href={`${desk.base}/high-schools`} />}
          >
            High schools
          </Button>
          <Button render={<Link href={`${desk.base}/new`} />}>
            {desk.add}
          </Button>
        </div>
      </div>

      <PortalPushBar pending={pending} />

      <DeskFilters
        searchPlaceholder="Search by name or #id"
        selects={deskSelects(kind, sports)}
      />

      {players.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-8 text-center text-sm">
          {filtered ? "Nobody matches these filters." : desk.empty}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {players.map((player) => (
            <li key={player.id}>
              <Link
                href={`${desk.base}/players/${player.id}`}
                className="hover:bg-muted/50 flex flex-wrap items-center gap-2 px-4 py-3"
              >
                <span className="font-medium">
                  {player.firstName} {player.lastName}
                  {player.suffix ? ` ${player.suffix}` : ""}
                </span>
                <span className="text-muted-foreground text-xs">
                  #{player.id}
                </span>
                {player.latest.map((row) => (
                  <Badge key={row.id} variant="secondary">
                    {row.sportSlug} {row.cycleYear}:{" "}
                    {STATUS_LABELS[row.status] ?? row.status}
                    {row.destinationName ? ` · ${row.destinationName}` : ""}
                  </Badge>
                ))}
                {player.pendingSince ? (
                  <Badge variant="outline">Not pushed</Badge>
                ) : null}
                {player.hiddenAt ? (
                  <Badge variant="destructive">Hidden</Badge>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <ListPagination
        total={total}
        pageSize={pageSize}
        page={filters.page}
        noun={
          kind === "transfer" ? ["player", "players"] : ["recruit", "recruits"]
        }
      />
    </div>
  );
}

/** A desk's player list: the transfer portal or high school recruiting. */
export function PlayerDeskList({
  kind,
  searchParams,
}: {
  kind: EntryKind;
  searchParams: DeskSearchParams;
}) {
  return (
    <Suspense fallback={<DeskFallback />}>
      <DeskContent kind={kind} searchParams={searchParams} />
    </Suspense>
  );
}
