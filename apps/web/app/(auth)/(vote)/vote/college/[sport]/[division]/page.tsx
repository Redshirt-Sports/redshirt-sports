import { SportSchema } from "@redshirt-sports/clients/espn";
import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import z from "zod";

import { PageIntroSkeleton } from "@/components/page-intro-skeleton";
import { VotePageAuth } from "@/features/voting/components/vote-page";
import { draftAwareParamsPage } from "@/lib/draft-cache";
import { noIndexRobots } from "@/lib/seo";

const ParamsSchema = z.object({
  sport: SportSchema,
  division: z.string(),
});

export const metadata: Metadata = {
  title: "Top 25 Voting",
  description: "Cast your ballot for a Redshirt Sports Top 25 poll.",
  robots: noIndexRobots,
};

async function renderVotePage(
  resolved: { sport: string; division: string },
  options: DynamicFetchOptions,
  searchParams: Promise<{ edit?: string }>,
) {
  const validationResult = ParamsSchema.safeParse(resolved);
  if (!validationResult.success) {
    notFound();
  }

  const { sport, division } = validationResult.data;

  return (
    // The ballot streams in after auth and is taller than a screen; holding a
    // screen's height keeps the footer from painting in view, then moving.
    <Suspense fallback={<div className="min-h-dvh" aria-hidden />}>
      {searchParams.then(({ edit }) => (
        <VotePageAuth
          sport={sport}
          division={division}
          options={options}
          wantsEdit={edit === "1"}
        />
      ))}
    </Suspense>
  );
}

export default function VotePage({
  params,
  searchParams,
}: {
  params: Promise<{ sport: string; division: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  return draftAwareParamsPage(
    params,
    <PageIntroSkeleton />,
    (resolved, options) => renderVotePage(resolved, options, searchParams),
  );
}
