import { JsonLdScript } from "@/components/json-ld";
import { summarizePredictionGroups } from "@/features/ratings/accuracy";
import { RatingsAccuracy } from "@/features/ratings/components/ratings-accuracy";
import { RatingsWeekView } from "@/features/ratings/components/ratings-week-view";
import {
  parseSort,
  parseSortDir,
  RATINGS_METHODOLOGY_PATH,
  ratingsPaths,
} from "@/features/ratings/format";
import {
  getCachedPredictionGroups,
  loadRatingsWeek,
  requirePool,
} from "@/features/ratings/ratings-queries";
import { validationReport } from "@/features/ratings/validation";
import { buildIndexedPageJsonLd } from "@/lib/page-json-ld";
import { sportHubPath, sportNavLabel } from "@/lib/sport-nav";

export type RatingsSort = {
  sort: ReturnType<typeof parseSort>;
  dir: ReturnType<typeof parseSortDir>;
};

/** The table's sort, from the page's query string. */
export function ratingsSort(
  query: Record<string, string | string[] | undefined>,
): RatingsSort {
  return { sort: parseSort(query.sort), dir: parseSortDir(query.dir) };
}

/** The pool's latest published week. */
export async function LatestRatings({
  sport,
  pool,
  sort,
  dir,
}: {
  sport: string;
  pool: string;
} & RatingsSort) {
  const model = await loadRatingsWeek({ sport, pool });
  return (
    <RatingsWeekView
      model={model}
      sort={sort}
      dir={dir}
      basePath={ratingsPaths(sport, pool).latest}
    />
  );
}

/** One published week of the pool's ratings. */
export async function WeekRatings({
  sport,
  pool,
  year,
  week,
  sort,
  dir,
}: {
  sport: string;
  pool: string;
  year: string;
  week: string;
} & RatingsSort) {
  const model = await loadRatingsWeek({ sport, pool, year, week });
  return (
    <RatingsWeekView
      model={model}
      sort={sort}
      dir={dir}
      basePath={ratingsPaths(sport, pool).week(
        model.week.year,
        model.week.segment,
      )}
    />
  );
}

export function accuracyTitle(poolName: string) {
  return `${poolName} Ratings Accuracy: Every Pick, Week by Week`;
}

export function accuracyDescription(poolName: string) {
  return `How often the ${poolName} ratings pick the winner, made before each week's games: this season week by week, every past season, and close games vs. mismatches.`;
}

/** How often the pool's ratings picked the winner. */
export async function Accuracy({
  sport,
  pool,
}: {
  sport: string;
  pool: string;
}) {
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
