import { RECRUITMENT_STATUSES } from "@redshirt-sports/db/portal";
import { Badge } from "@redshirt-sports/ui/components/badge";
import { Button } from "@redshirt-sports/ui/components/button";
import Link from "next/link";

import { type DeskFilterSelect, DeskFilters } from "@/components/desk-filters";
import { ListPagination } from "@/components/list-pagination";
import { placeOf } from "@/features/high-schools/high-schools-format";
import type { EntryKind } from "@/features/portal/components/entry-fields";
import { PortalPushBar } from "@/features/portal/components/push-bar";
import { DESKS } from "@/features/portal/desks";
import { STATUS_LABELS } from "@/features/portal/labels";
import { getPortalDesk } from "@/features/portal/portal-queries";

/** The desk's search params, as the page resolved them. */
export type DeskSearchParams = Record<string, string | string[] | undefined>;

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

/** The desk's heading and its links. Static, so it paints before the list. */
export function PlayerDeskHeader({ kind }: { kind: EntryKind }) {
  const desk = DESKS[kind];
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        <p className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase">
          {desk.eyebrow}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{desk.title}</h1>
        <p className="text-muted-foreground max-w-2xl text-sm">{desk.blurb}</p>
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
        <Button render={<Link href={`${desk.base}/new`} />}>{desk.add}</Button>
      </div>
    </div>
  );
}

/** A desk's list of players, filtered and paged by the URL. */
export async function PlayerDeskList({
  kind,
  searchParams,
}: {
  kind: EntryKind;
  searchParams: DeskSearchParams;
}) {
  const desk = DESKS[kind];
  const { pending, players, sports, total, filters, pageSize, highSchool } =
    await getPortalDesk({ ...searchParams, kind });
  const filtered =
    filters.highSchool !== undefined ||
    Boolean(filters.q) ||
    Boolean(filters.pending) ||
    [filters.sport, filters.status, filters.cycle, filters.show].some(
      (value) => value !== undefined,
    );

  return (
    <div className="flex flex-col gap-6">
      <PortalPushBar pending={pending} />

      <DeskFilters
        searchPlaceholder="Search by name or #id"
        selects={deskSelects(kind, sports)}
      />

      {filters.highSchool !== undefined ? (
        <p className="bg-muted/50 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-4 py-3 text-sm">
          <span>
            {highSchool ? (
              <>
                Players from <strong>{highSchool.name}</strong>
                {placeOf(highSchool) ? ` (${placeOf(highSchool)})` : ""}, on
                both desks.
              </>
            ) : (
              "That high school isn't on the list any more."
            )}
          </span>
          <Link
            href={`${desk.base}/high-schools`}
            className="underline underline-offset-4"
          >
            Back to high schools
          </Link>
          <Link href={desk.base} className="underline underline-offset-4">
            Show every player
          </Link>
        </p>
      ) : null}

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

export function PlayerDeskListSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="bg-muted h-14 w-full animate-pulse rounded-lg" />
      <div className="bg-muted h-9 w-full animate-pulse rounded-md" />
      <div className="bg-muted h-80 w-full animate-pulse rounded-xl" />
    </div>
  );
}
