import { bowlProjectionName } from "@redshirt-sports/db/bowl-projections";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getBowlProjectionPage } from "@/features/bowls/bowls-queries";
import { BowlProjectionEditor } from "@/features/bowls/components/bowl-projection-editor";

/** One projection: its heading, byline and embed id, and the pick editor. */
export async function BowlProjectionDesk({
  projectionId,
}: {
  projectionId: string;
}) {
  const page = await getBowlProjectionPage(projectionId);
  if (!page) notFound();
  const { projection, author, rows, schools, canEdit, publicUrl } = page;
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
        canEdit={canEdit}
        publicUrl={publicUrl}
        rows={rows}
        schools={schools}
      />
    </div>
  );
}

export function BowlProjectionDeskSkeleton() {
  return (
    <div className="flex flex-col gap-6 p-6" aria-busy="true">
      <span className="sr-only">Loading the projection</span>
      <Skeleton className="h-24 w-full max-w-2xl" />
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
