import "server-only";

import {
  bowlPaths,
  buildBowlMatchups,
} from "@redshirt-sports/db/bowl-projections";
import {
  getBowlProjection,
  getSeasonForSport,
  getSportIdBySlug,
  getUserDisplayFields,
  listBowlProjections,
  listBowlSchoolOptions,
  listBowlSeasonGames,
  listProjectionWeeks,
} from "@redshirt-sports/db/queries";
import {
  authorsByIdQuery,
  bylineAuthorsQuery,
} from "@redshirt-sports/sanity/queries";

import {
  BOWL_SPORT,
  bowlsSanity,
  canEditBowlProjection,
} from "@/features/bowls/bowls";
import type { BowlEditorRow } from "@/features/bowls/components/bowl-projection-editor";
import { requireArea } from "@/lib/access";
import { currentFootballSeasonYear } from "@/lib/bracket-season";
import { resolvePublicSiteUrl } from "@/lib/site";

const dayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

// Reads behind the bowls desk that must show the latest save, so none is
// cached: pages stream them inside Suspense.

/**
 * The bowls desk: this season's bowls and weeks, every projection with its
 * byline and whether this writer may edit it, and the authors to pick from.
 */
export async function getBowlsDesk() {
  const access = await requireArea("bowls");
  const year = currentFootballSeasonYear();
  const sportId = await getSportIdBySlug(BOWL_SPORT);
  const season = sportId ? await getSeasonForSport(sportId, year) : null;
  const [projections, authors, weeks, games, user] = await Promise.all([
    listBowlProjections(),
    bowlsSanity.fetch(bylineAuthorsQuery),
    season ? listProjectionWeeks(season.id) : [],
    season ? listBowlSeasonGames(season.id) : [],
    getUserDisplayFields(access.userId),
  ]);
  const authorNames = new Map(
    authors.map((author) => [author._id, author.name]),
  );
  // Writers usually byline themselves: preselect the author with their name.
  const myName = user ? `${user.firstName} ${user.lastName}`.trim() : "";
  const myAuthor = authors.find(
    (author) => author.name?.toLowerCase() === myName.toLowerCase(),
  );
  return {
    access,
    year,
    season,
    weeks,
    bowlCount: games.length,
    authors: authors.map((author) => ({
      id: author._id,
      name: author.name ?? "Author",
    })),
    myAuthorId: myAuthor?._id ?? null,
    projections: projections.map((projection) => ({
      ...projection,
      byline: projection.authorSanityId
        ? (authorNames.get(projection.authorSanityId) ?? "Unknown writer")
        : "Redshirt Sports",
      canEdit: canEditBowlProjection(access, projection),
    })),
  };
}

/**
 * One projection for its editor: a row per bowl with the picks so far, the
 * schools to pick from, and where it shows on the site. Null when it's gone.
 */
export async function getBowlProjectionPage(projectionId: string) {
  const access = await requireArea("bowls");
  const detail = await getBowlProjection(projectionId);
  if (!detail) return null;
  const { projection } = detail;

  const [schools, authors] = await Promise.all([
    listBowlSchoolOptions(projection.sportId),
    projection.authorSanityId
      ? bowlsSanity.fetch(authorsByIdQuery, {
          ids: [projection.authorSanityId],
        })
      : [],
  ]);
  const author = authors[0];

  const rows: BowlEditorRow[] = buildBowlMatchups(
    detail.games,
    detail.picks,
  ).map(({ game, a, b }) => ({
    seasonGameId: game.id,
    name: game.name,
    when: game.kickoffAt ? dayFormat.format(game.kickoffAt) : "Date TBA",
    tieIns: game.tieIns,
    a: {
      schoolId: a?.team.schoolId ?? null,
      replacesSchoolId: a?.replaces?.schoolId ?? null,
    },
    b: {
      schoolId: b?.team.schoolId ?? null,
      replacesSchoolId: b?.replaces?.schoolId ?? null,
    },
  }));

  const paths = bowlPaths(projection.sportSlug, projection.year);
  const publicPath =
    projection.kind === "official" || !author?.slug
      ? paths.season
      : paths.projection(author.slug, projection.weekNumber ?? 0);

  return {
    projection,
    author,
    rows,
    schools,
    canEdit: canEditBowlProjection(access, projection),
    publicUrl: `${resolvePublicSiteUrl()}${publicPath}`,
  };
}
