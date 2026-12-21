import { JsonLdScript } from "@/components/json-ld";
import { RatingsHeader } from "@/features/ratings/components/ratings-header";
import { RatingsTable } from "@/features/ratings/components/ratings-table";
import { buildRatingsDatasetJsonLd } from "@/features/ratings/dataset-json-ld";
import type { SortDir, SortKey } from "@/features/ratings/format";
import type { RatingsWeekModel } from "@/features/ratings/ratings-queries";

/** The latest page and every archived week render the same view. */
export function RatingsWeekView({
  model,
  sort,
  dir = "asc",
  basePath,
}: {
  model: RatingsWeekModel;
  sort: SortKey;
  dir?: SortDir;
  basePath: string;
}) {
  const { pool } = model;
  // Team names go to the team page: its ratings card has the week-by-week
  // trend and links its team sheet.
  const teamHref = (slug: string) => `/college/teams/${slug}`;
  return (
    <>
      <JsonLdScript
        id="ratings-dataset"
        data={buildRatingsDatasetJsonLd(model, basePath)}
      />
      <RatingsHeader model={model} />
      <RatingsTable
        rows={model.rows}
        poolName={pool.name}
        benchmark={model.run.params.benchmark}
        sort={sort}
        dir={dir}
        basePath={basePath}
        teamHref={teamHref}
      />
      <p className="text-muted-foreground py-4 text-xs">
        Only games between two {pool.name} teams count. Method v
        {model.run.methodVersion} · {model.run.gameCount} {pool.name} games ·
        run {model.run.checksum.slice(0, 12)}
      </p>
    </>
  );
}
