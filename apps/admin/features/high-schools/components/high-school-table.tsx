import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@redshirt-sports/ui/components/table";
import Link from "next/link";

import { ListPagination } from "@/components/list-pagination";
import { HighSchoolRowActions } from "@/features/high-schools/components/high-school-row-actions";
import type { HighSchoolFilters } from "@/features/high-schools/high-schools-filters";
import { placeOf, plural } from "@/features/high-schools/high-schools-format";
import {
  getHighSchoolsTable,
  type HighSchoolRow,
} from "@/features/high-schools/high-schools-queries";

/** How many players went there, linking to them in the desk's player list. */
function SchoolPlayers({
  school,
  base,
}: {
  school: HighSchoolRow;
  base: string;
}) {
  if (school.players === 0) {
    return <span className="text-muted-foreground">None</span>;
  }
  return (
    <Link
      href={`${base}?highSchool=${school.id}`}
      className="tabular-nums underline underline-offset-4"
    >
      {plural(school.players, "player")}
      <span className="sr-only"> from {school.name}</span>
    </Link>
  );
}

/**
 * One page of the high school list, with how many players each school has
 * and its edit and merge actions.
 */
export async function HighSchoolTable({
  filters,
  base,
}: {
  filters: HighSchoolFilters;
  /** The desk this page sits under: /portal or /recruiting. */
  base: string;
}) {
  const { schools, total, page, pageSize } = await getHighSchoolsTable(filters);
  const filtered =
    filters.query !== "" || filters.state !== null || filters.players !== null;

  if (total === 0) {
    return (
      <p className="text-muted-foreground py-6 text-sm">
        {filtered
          ? "No high school matches these filters."
          : "No high schools yet."}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ListPagination
        total={total}
        page={page}
        pageSize={pageSize}
        noun={["high school", "high schools"]}
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>City, state</TableHead>
            <TableHead>Players</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {schools.map((school) => (
            <TableRow key={school.id}>
              <TableCell className="font-medium">{school.name}</TableCell>
              <TableCell className="text-muted-foreground">
                {placeOf(school) || "—"}
              </TableCell>
              <TableCell>
                <SchoolPlayers school={school} base={base} />
              </TableCell>
              <TableCell className="text-right">
                <HighSchoolRowActions
                  school={{
                    id: school.id,
                    name: school.name,
                    city: school.city,
                    state: school.state,
                    players: school.players,
                  }}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function HighSchoolTableSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">Loading high schools</span>
      <Skeleton className="h-9 w-64" />
      <div className="flex flex-col gap-px">
        <Skeleton className="h-10 w-full" />
        {Array.from({ length: 12 }, (_, index) => (
          <Skeleton key={index} className="h-[49px] w-full rounded-none" />
        ))}
      </div>
    </div>
  );
}
