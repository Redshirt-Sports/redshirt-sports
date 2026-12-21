import type { Metadata } from "next";
import { Suspense } from "react";

import {
  bowlDescription,
  bowlTitle,
  loadBowlProjectionPage,
} from "@/features/bowls/bowls-queries";
import { ProjectionBowls } from "@/features/bowls/components/bowl-pages";
import { BowlSkeleton } from "@/features/bowls/components/bowl-skeleton";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{
  sport: string;
  year: string;
  author: string;
  week: string;
}>;

/** One writer's projection for a week, kept after newer weeks. */
export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const input = await params;
  const model = await loadBowlProjectionPage(input);
  return getPageMetadata({
    title: `${bowlTitle(model.edition)}${model.edition.author ? ` by ${model.edition.author.name}` : ""}`,
    description: bowlDescription(model.edition),
    slug: `/college/${input.sport}/bowls/${input.year}/projections/${input.author}/${input.week}`,
  });
}

export default function ProjectionBowlsPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<BowlSkeleton />}>
      {params.then(({ sport, year, author, week }) => (
        <ProjectionBowls
          sport={sport}
          year={year}
          author={author}
          week={week}
        />
      ))}
    </Suspense>
  );
}
