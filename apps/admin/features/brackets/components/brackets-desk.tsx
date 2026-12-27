import { Badge } from "@redshirt-sports/ui/components/badge";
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

import { getBracketsDesk } from "@/features/brackets/brackets-queries";
import { BracketCreateForm } from "@/features/brackets/components/bracket-create-form";
import { bracketEditionName, bracketFormatLabel } from "@/lib/bracket-season";

/** Start a bracket, and every bracket so far. */
export async function BracketsDesk() {
  const { year, editions, formats } = await getBracketsDesk();
  return (
    <div className="flex flex-col gap-6">
      <BracketCreateForm
        year={year}
        formats={formats}
        editions={editions
          .filter((edition) => edition.year === year)
          .map((edition) => ({
            id: edition.id,
            formatId: edition.formatId,
            kind: edition.kind,
            weekNumber: edition.weekNumber,
          }))}
      />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Season</TableHead>
            <TableHead>Format</TableHead>
            <TableHead>Bracket</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {editions.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-muted-foreground">
                No brackets yet.
              </TableCell>
            </TableRow>
          ) : (
            editions.map((edition) => (
              <TableRow key={edition.id}>
                <TableCell>{edition.year}</TableCell>
                <TableCell>{bracketFormatLabel(edition)}</TableCell>
                <TableCell>
                  <Link
                    href={`/brackets/${edition.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {bracketEditionName(edition)}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      edition.status === "published" ? "default" : "secondary"
                    }
                  >
                    {edition.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {edition.updatedAt?.toLocaleString("en-US", {
                    timeZone: "America/New_York",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export function BracketsDeskSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only">Loading brackets</span>
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
