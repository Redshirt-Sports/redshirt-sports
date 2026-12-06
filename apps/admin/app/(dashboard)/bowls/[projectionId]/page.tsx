import {
  bowlPaths,
  bowlProjectionName,
  buildBowlMatchups,
} from "@redshirt-sports/db/bowl-projections";
import {
  getBowlProjection,
  listBowlSchoolOptions,
} from "@redshirt-sports/db/queries";
import { authorsByIdQuery } from "@redshirt-sports/sanity/queries";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import {
  type BowlEditorRow,
  BowlProjectionEditor,
} from "@/components/bowl-projection-editor";
import { requireArea } from "@/lib/access";
import { bowlsSanity, canEditBowlProjection } from "@/lib/bowls";
import { resolvePublicSiteUrl } from "@/lib/site";

type Params = Promise<{ projectionId: string }>;

const dayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

function ProjectionFallback() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="bg-muted h-9 w-64 max-w-full animate-pulse rounded" />
      <div className="bg-muted h-80 w-full animate-pulse rounded-xl" />
    </div>
  );
}

async function ProjectionContent({ params }: { params: Params }) {
  const access = await requireArea("bowls");
  const { projectionId } = await params;
  const detail = await getBowlProjection(projectionId);
  if (!detail) notFound();
  const { projection } = detail;

  const [schools, authors] = await Promise.all([
    listBowlSchoolOptions(projection.sportId),
    projection.authorSanityId
      ? bowlsSanity.fetch(authorsByIdQuery, {
          ids: [projection.authorSanityId],
        })
      : [],
  ]);
  const author = authors[0];

  const rows: BowlEditorRow[] = buildBowlMatchups(
    detail.games,
    detail.picks,
  ).map(({ game, a, b }) => ({
    seasonGameId: game.id,
    name: game.name,
    when: game.kickoffAt ? dayFormat.format(game.kickoffAt) : "Date TBA",
    tieIns: game.tieIns,
    a: {
      schoolId: a?.team.schoolId ?? null,
      replacesSchoolId: a?.replaces?.schoolId ?? null,
    },
    b: {
      schoolId: b?.team.schoolId ?? null,
      replacesSchoolId: b?.replaces?.schoolId ?? null,
    },
  }));

  const paths = bowlPaths(projection.sportSlug, projection.year);
  const publicPath =
    projection.kind === "official" || !author?.slug
      ? paths.season
      : paths.projection(author.slug, projection.weekNumber ?? 0);

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <Link
          href="/bowls"
          className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase hover:underline"
        >
          Bowl projections
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">
          {projection.year} bowls: {bowlProjectionName(projection)}
        </h1>
        <p className="text-muted-foreground text-sm">
          {projection.kind === "official"
            ? "The announced matchups, under the Redshirt Sports name."
            : `By ${author?.name ?? "an unknown writer"}.`}
        </p>
        <p className="text-muted-foreground font-mono text-xs">
          Embed ID {projection.id}
        </p>
      </div>

      {rows.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border p-4 text-sm">
          The {projection.year} bowl list is empty, so there is nothing to pick
          yet.
        </p>
      ) : null}

      <BowlProjectionEditor
        projection={{
          id: projection.id,
          status: projection.status,
          articleUrl: projection.articleUrl,
          publicNote: projection.publicNote,
        }}
        canEdit={canEditBowlProjection(access, projection)}
        publicUrl={`${resolvePublicSiteUrl()}${publicPath}`}
        rows={rows}
        schools={schools}
      />
    </div>
  );
}

export default function BowlProjectionPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<ProjectionFallback />}>
      <ProjectionContent params={params} />
    </Suspense>
  );
}
