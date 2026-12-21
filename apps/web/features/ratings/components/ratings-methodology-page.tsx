import { notFound } from "next/navigation";
import { connection } from "next/server";

import { JsonLdScript } from "@/components/json-ld";
import type { MethodologyPool } from "@/features/ratings/components/ratings-methodology";
import { RatingsMethodology } from "@/features/ratings/components/ratings-methodology";
import {
  RATINGS_METHODOLOGY_PATH,
  ratingsPaths,
} from "@/features/ratings/format";
import { getCachedPublicPools } from "@/features/ratings/ratings-queries";
import { buildIndexedPageJsonLd } from "@/lib/page-json-ld";

export const TITLE = "How Our Computer Ratings & Strength of Schedule Work";
export const DESCRIPTION =
  "The full method behind Redshirt Sports' strength of schedule, strength of record, and power ratings, counting only games between teams at the same level, with every fitted number.";

/** Every public pool's method, or a 404 until one is public. */
export async function RatingsMethodologyPage() {
  // Decide 404 vs page per request: prerendered at build, a pool made public
  // later stays a 404 on any deployment whose ratings cache admin doesn't expire.
  await connection();
  const pools: MethodologyPool[] = (await getCachedPublicPools()).map(
    (pool) => {
      const paths = ratingsPaths(pool.sportSlug, pool.slug);
      return {
        label: `${pool.name} ${pool.sportName.toLowerCase()}`,
        name: pool.name,
        anchor: `${pool.sportSlug}-${pool.slug}`,
        config: pool.config,
        methodVersion: pool.methodVersion,
        ratingsHref: paths.latest,
        accuracyHref: paths.accuracy,
      };
    },
  );
  // Nothing public yet (or the ratings tables aren't migrated): no page to index.
  if (pools.length === 0) notFound();
  return (
    <div className="mx-auto w-full max-w-site min-w-0 px-4 pb-12 lg:px-6">
      <JsonLdScript
        id="ratings-methodology-json-ld"
        data={buildIndexedPageJsonLd({
          name: TITLE,
          description: DESCRIPTION,
          path: RATINGS_METHODOLOGY_PATH,
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: "Ratings methodology", path: RATINGS_METHODOLOGY_PATH },
          ],
        })}
      />
      <RatingsMethodology pools={pools} />
    </div>
  );
}
