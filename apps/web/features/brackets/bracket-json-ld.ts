import {
  type BracketPageModel,
  bracketPaths,
} from "@/features/brackets/brackets-queries";
import {
  bracketDescription,
  bracketTitle,
} from "@/features/brackets/components/bracket-page-view";
import { buildIndexedPageJsonLd, type PageCrumb } from "@/lib/page-json-ld";
import { sportCrumbs } from "@/lib/projection-page-json-ld";

/**
 * A playoff bracket page: Home › sport › division playoffs, then the season
 * and the week when `path` is a season or projection page.
 */
export function bracketPageJsonLd(
  edition: BracketPageModel["edition"],
  path: string,
) {
  const division = edition.divisionSlug ?? "";
  const paths = bracketPaths(edition.sportSlug, division);
  const season = paths.season(edition.year);
  const breadcrumbs: PageCrumb[] = [
    ...sportCrumbs(edition.sportSlug),
    { name: `${division.toUpperCase()} Playoffs`, path: paths.landing },
  ];
  if (path !== paths.landing) {
    breadcrumbs.push({ name: String(edition.year), path: season });
  }
  if (path !== paths.landing && path !== season) {
    breadcrumbs.push({ name: `Week ${edition.weekNumber} projection`, path });
  }
  return buildIndexedPageJsonLd({
    name: bracketTitle(edition),
    description: bracketDescription(edition),
    path,
    breadcrumbs,
  });
}
