import Link from "next/link";

import { BowlGrid } from "@/components/bowls/bowl-grid";
import {
  bowlEditionLabel,
  bowlEditionPath,
  getBowlAuthors,
  getCachedPublishedBowlProjection,
} from "@/lib/bowl-data";

/**
 * An article's `bowlProjectionEmbed` block. Renders nothing for a draft or a
 * deleted projection, so an unpublished one never leaks into a live story.
 */
export async function BowlEmbed({
  projectionId,
  caption,
}: {
  projectionId: string;
  caption?: string | null;
}) {
  const published = await getCachedPublishedBowlProjection(projectionId);
  if (!published) return null;
  const { projection, matchups } = published;
  const authors = await getBowlAuthors([projection.authorSanityId]);
  const edition = {
    ...projection,
    author: projection.authorSanityId
      ? (authors.get(projection.authorSanityId) ?? null)
      : null,
  };

  return (
    <figure className="not-prose my-8 flex flex-col gap-3 rounded-lg border border-border p-3">
      <BowlGrid matchups={matchups} className="lg:grid-cols-2" />
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-muted-foreground text-sm">
        <span>
          {caption ?? `${edition.year} bowls: ${bowlEditionLabel(edition)}`}
        </span>
        <Link
          href={bowlEditionPath(edition)}
          className="font-medium text-foreground underline underline-offset-4"
        >
          View all bowl projections
        </Link>
      </figcaption>
    </figure>
  );
}
