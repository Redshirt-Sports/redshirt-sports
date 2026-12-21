import { bowlPaths } from "@redshirt-sports/db/bowl-projections";

import {
  type BowlEdition,
  bowlDescription,
  bowlTitle,
} from "@/features/bowls/bowls-queries";
import { buildIndexedPageJsonLd, type PageCrumb } from "@/lib/page-json-ld";
import { sportCrumbs } from "@/lib/projection-page-json-ld";

/**
 * A bowls page: Home › sport › bowls, then the season and the writer's week
 * when `path` is a season or projection page.
 */
export function bowlPageJsonLd(edition: BowlEdition, path: string) {
  const paths = bowlPaths(edition.sportSlug, edition.year);
  const breadcrumbs: PageCrumb[] = [
    ...sportCrumbs(edition.sportSlug),
    { name: "Bowls", path: paths.landing },
  ];
  if (path !== paths.landing) {
    breadcrumbs.push({ name: String(edition.year), path: paths.season });
  }
  if (path !== paths.landing && path !== paths.season) {
    const byline = edition.author ? ` by ${edition.author.name}` : "";
    breadcrumbs.push({ name: `Week ${edition.weekNumber}${byline}`, path });
  }
  return buildIndexedPageJsonLd({
    name: bowlTitle(edition),
    description: bowlDescription(edition),
    path,
    breadcrumbs,
  });
}
