import { bowlProjectionName } from "@redshirt-sports/db/bowl-projections";
import { Badge } from "@redshirt-sports/ui/components/badge";
import { Button } from "@redshirt-sports/ui/components/button";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@redshirt-sports/ui/components/table";
import { IconListDetails } from "@tabler/icons-react";
import Link from "next/link";

import { getBowlsDesk } from "@/features/bowls/bowls-queries";
import { BowlCreateForm } from "@/features/bowls/components/bowl-create-form";

/** Start a projection, and every projection so far. */
export async function BowlsDesk() {
  const data = await getBowlsDesk();
  const { access, year, season, projections } = data;
  const thisSeason = projections.filter(
    (projection) => projection.seasonId === season?.id,
  );
  return (
    <div className="flex flex-col gap-6">
      {access.isAdmin ? (
        <div>
          <Button variant="outline" render={<Link href="/bowls/season" />}>
            <IconListDetails aria-hidden="true" />
            {year} bowl list ({data.bowlCount})
          </Button>
        </div>
      ) : null}

      {season && data.bowlCount > 0 ? (
        <BowlCreateForm
          year={year}
          seasonId={season.id}
          weeks={data.weeks}
          authors={data.authors}
          defaultAuthorId={data.myAuthorId}
          canMakeOfficial={access.isAdmin}
          projections={thisSeason.map((projection) => ({
            id: projection.id,
            kind: projection.kind,
            weekNumber: projection.weekNumber,
            authorSanityId: projection.authorSanityId,
            byline: projection.byline,
          }))}
        />
      ) : (
        <p className="text-muted-foreground rounded-xl border p-4 text-sm">
          {season
            ? `The ${year} bowl list is empty. ${access.isAdmin ? "Set it up first." : "An admin needs to set it up first."}`
            : `There is no ${year} football season yet.`}
        </p>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Season</TableHead>
            <TableHead>Projection</TableHead>
            <TableHead>Byline</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Updated</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {projections.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-muted-foreground">
                No projections yet.
              </TableCell>
            </TableRow>
          ) : (
            projections.map((projection) => (
              <TableRow key={projection.id}>
                <TableCell>{projection.year}</TableCell>
                <TableCell>
                  <Link
                    href={`/bowls/${projection.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {bowlProjectionName(projection)}
                  </Link>
                  {projection.canEdit ? null : (
                    <span className="text-muted-foreground ml-2 text-xs">
                      view only
                    </span>
                  )}
                </TableCell>
                <TableCell>{projection.byline}</TableCell>
                <TableCell>
                  <Badge
                    variant={
                      projection.status === "published"
                        ? "default"
                        : "secondary"
                    }
                  >
                    {projection.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {projection.updatedAt?.toLocaleString("en-US", {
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

export function BowlsDeskSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only">Loading bowl projections</span>
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
