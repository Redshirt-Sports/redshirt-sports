import { bowlProjectionName } from "@redshirt-sports/db/bowl-projections";
import {
  getSeasonForSport,
  getSportIdBySlug,
  getUserDisplayFields,
  listBowlProjections,
  listBowlSeasonGames,
  listProjectionWeeks,
} from "@redshirt-sports/db/queries";
import { bylineAuthorsQuery } from "@redshirt-sports/sanity/queries";
import { Badge } from "@redshirt-sports/ui/components/badge";
import { Button } from "@redshirt-sports/ui/components/button";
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
import { Suspense } from "react";

import { BowlCreateForm } from "@/components/bowl-create-form";
import { requireArea } from "@/lib/access";
import { BOWL_SPORT, bowlsSanity, canEditBowlProjection } from "@/lib/bowls";
import { currentFootballSeasonYear } from "@/lib/bracket-season";

async function loadBowlsDesk() {
  const access = await requireArea("bowls");
  const year = currentFootballSeasonYear();
  const sportId = await getSportIdBySlug(BOWL_SPORT);
  const season = sportId ? await getSeasonForSport(sportId, year) : null;
  const [projections, authors, weeks, games, user] = await Promise.all([
    listBowlProjections(),
    bowlsSanity.fetch(bylineAuthorsQuery),
    season ? listProjectionWeeks(season.id) : [],
    season ? listBowlSeasonGames(season.id) : [],
    getUserDisplayFields(access.userId),
  ]);
  const authorNames = new Map(
    authors.map((author) => [author._id, author.name]),
  );
  // Writers usually byline themselves: preselect the author with their name.
  const myName = user ? `${user.firstName} ${user.lastName}`.trim() : "";
  const myAuthor = authors.find(
    (author) => author.name?.toLowerCase() === myName.toLowerCase(),
  );
  return {
    access,
    year,
    season,
    weeks,
    bowlCount: games.length,
    authors: authors.map((author) => ({
      id: author._id,
      name: author.name ?? "Author",
    })),
    myAuthorId: myAuthor?._id ?? null,
    projections: projections.map((projection) => ({
      ...projection,
      byline: projection.authorSanityId
        ? (authorNames.get(projection.authorSanityId) ?? "Unknown writer")
        : "Redshirt Sports",
      canEdit: canEditBowlProjection(access, projection),
    })),
  };
}

function BowlsFallback() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="bg-muted h-9 w-64 max-w-full animate-pulse rounded" />
      <div className="bg-muted h-40 w-full animate-pulse rounded-xl" />
    </div>
  );
}

async function BowlsContent() {
  const data = await loadBowlsDesk();
  const { access, year, season, projections } = data;
  const thisSeason = projections.filter(
    (projection) => projection.seasonId === season?.id,
  );
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase">
            Bowl projections
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">Bowls</h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            Each writer makes their own projection for a week; start one from an
            earlier week to carry its picks over. When a team declines a bid,
            put the new team in and mark who it replaced. Published projections
            update on the site and in every article that embeds them.
          </p>
        </div>
        {access.isAdmin ? (
          <Button variant="outline" render={<Link href="/bowls/season" />}>
            <IconListDetails />
            {year} bowl list ({data.bowlCount})
          </Button>
        ) : null}
      </div>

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

export default function BowlsPage() {
  return (
    <Suspense fallback={<BowlsFallback />}>
      <BowlsContent />
    </Suspense>
  );
}
