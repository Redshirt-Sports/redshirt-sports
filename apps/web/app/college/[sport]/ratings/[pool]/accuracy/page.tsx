import type { Metadata } from "next";
import { Suspense } from "react";

import { JsonLdScript } from "@/components/json-ld";
import { RatingsAccuracy } from "@/components/ratings/ratings-accuracy";
import { RatingsSkeleton } from "@/components/ratings/ratings-skeleton";
import { getPageMetadata } from "@/lib/global-seo-settings";
import { buildIndexedPageJsonLd } from "@/lib/page-json-ld";
import { summarizePredictionGroups } from "@/lib/ratings/accuracy";
import { getCachedPredictionGroups, requirePool } from "@/lib/ratings/data";
import { RATINGS_METHODOLOGY_PATH, ratingsPaths } from "@/lib/ratings/format";
import { validationReport } from "@/lib/ratings/validation";
import { sportHubPath, sportNavLabel } from "@/lib/sport-nav";

function accuracyTitle(poolName: string) {
  return `${poolName} Ratings Accuracy: Every Pick, Week by Week`;
}

function accuracyDescription(poolName: string) {
  return `How often the ${poolName} ratings pick the winner, made before each week's games: this season week by week, every past season, and close games vs. mismatches.`;
}

type Params = Promise<{ sport: string; pool: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, pool } = await params;
  const found = await requirePool(sport, pool);
  return getPageMetadata({
    title: accuracyTitle(found.name),
    description: accuracyDescription(found.name),
    slug: ratingsPaths(sport, pool).accuracy,
  });
}

async function Accuracy({ params }: { params: Params }) {
  const { sport, pool } = await params;
  const found = await requirePool(sport, pool);
  const groups = await getCachedPredictionGroups(sport, pool, found.id);
  const paths = ratingsPaths(sport, pool);
  return (
    <>
      <JsonLdScript
        id={`ratings-accuracy-${sport}-${pool}`}
        data={buildIndexedPageJsonLd({
          name: accuracyTitle(found.name),
          description: accuracyDescription(found.name),
          path: paths.accuracy,
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: sportNavLabel(sport, sport), path: sportHubPath(sport) },
            { name: `${found.name} Ratings`, path: paths.latest },
            { name: "Accuracy", path: paths.accuracy },
          ],
        })}
      />
      <RatingsAccuracy
        poolName={found.name}
        summary={summarizePredictionGroups(groups)}
        report={validationReport(sport, pool)}
        methodologyHref={RATINGS_METHODOLOGY_PATH}
        ratingsHref={paths.latest}
      />
    </>
  );
}

export default function RatingsAccuracyPage(props: { params: Params }) {
  return (
    <Suspense fallback={<RatingsSkeleton />}>
      <Accuracy {...props} />
    </Suspense>
  );
}
