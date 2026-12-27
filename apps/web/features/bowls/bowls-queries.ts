import "server-only";

import {
  type BowlMatchup,
  bowlPaths,
  bowlProjectionName,
  buildBowlMatchups,
} from "@redshirt-sports/db/bowl-projections";
import {
  BOWLS_CACHE_TAG,
  bowlProjectionTag,
  bowlSeasonTag,
} from "@redshirt-sports/db/bowl-projections/cache-tags";
import {
  type BowlProjectionSummary,
  getPublishedBowlProjection,
  getPublishedBowlProjections,
  listAllPublishedBowlProjections,
  listPublishedBowlSeasons,
} from "@redshirt-sports/db/queries";
import { authorsByIdQuery } from "@redshirt-sports/sanity/queries";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";

import { sanityFetchPage } from "@/lib/sanity-fetch";

/** Only football has bowls. */
export const BOWL_SPORTS = ["football"] as const;

/**
 * Admin saves expire these tags immediately. The long lifetime is only the
 * backup for a missed revalidation.
 */
const BOWLS_CACHE_LIFE = {
  stale: 300,
  revalidate: 604800,
  expire: 2592000,
} as const;

export type BowlAuthor = {
  id: string;
  name: string;
  slug: string;
  image: unknown;
};

/** A published projection as listed: its summary and its byline. */
export type BowlEdition = BowlProjectionSummary & {
  author: BowlAuthor | null;
};

export type BowlPageModel = {
  edition: BowlEdition;
  matchups: BowlMatchup[];
  /** The season's published editions: official first, then newest week. */
  editions: BowlEdition[];
  /** Seasons with a published projection, newest first. */
  seasons: number[];
  /**
   * For a writer's projection: their previous published week, and the teams
   * new to a bowl since then, as `bowlPickKey`s.
   */
  changes: { since: BowlEdition; keys: string[] } | null;
};

/** Identifies a team in a bowl, whichever side it's on. */
export function bowlPickKey(seasonGameId: string, schoolId: string) {
  return `${seasonGameId}:${schoolId}`;
}

/**
 * The writer's newest published week before this one, if any. Editions come
 * newest week first.
 */
function previousEdition(edition: BowlEdition, editions: BowlEdition[]) {
  if (edition.kind !== "projection") return null;
  const week = Number(edition.weekNumber);
  return (
    editions.find(
      (item) =>
        item.kind === "projection" &&
        item.authorSanityId === edition.authorSanityId &&
        Number(item.weekNumber) < week,
    ) ?? null
  );
}

function picksOf(matchups: BowlMatchup[]) {
  return matchups.flatMap(({ game, a, b }) =>
    [a, b].flatMap((pick) =>
      pick ? [bowlPickKey(game.id, pick.team.schoolId)] : [],
    ),
  );
}

function assertBowlSport(sport: string) {
  if (!(BOWL_SPORTS as readonly string[]).includes(sport)) notFound();
}

function parseYear(value: string) {
  return /^\d{4}$/.test(value) ? Number(value) : null;
}

/** "week-14" → 14. */
export function parseBowlWeek(segment: string) {
  const match = /^week-(\d{1,2})$/.exec(segment);
  return match ? Number(match[1]) : null;
}

/** Where an edition lives; a projection whose writer is gone falls back to the season. */
export function bowlEditionPath(edition: BowlEdition) {
  const paths = bowlPaths(edition.sportSlug, edition.year);
  return edition.kind === "projection" &&
    edition.author &&
    edition.weekNumber !== null
    ? paths.projection(edition.author.slug, edition.weekNumber)
    : paths.season;
}

/** "Week 14 · Jane Doe" or "Official lineup", for pickers. */
export function bowlEditionLabel(edition: BowlEdition) {
  const name = bowlProjectionName(edition);
  return edition.kind === "projection" && edition.author
    ? `${name} · ${edition.author.name}`
    : name;
}

export async function getCachedBowlSeasons(sport: string) {
  "use cache: remote";
  cacheTag(BOWLS_CACHE_TAG);
  cacheLife(BOWLS_CACHE_LIFE);
  return listPublishedBowlSeasons(sport);
}

async function getCachedPublishedBowlEditions(sport: string, year: number) {
  "use cache: remote";
  cacheTag(BOWLS_CACHE_TAG, bowlSeasonTag(sport, year));
  cacheLife(BOWLS_CACHE_LIFE);
  return getPublishedBowlProjections({ sportSlug: sport, year });
}

/** Every published projection, for the sitemap. */
export async function getCachedAllPublishedBowls() {
  "use cache: remote";
  cacheTag(BOWLS_CACHE_TAG);
  cacheLife(BOWLS_CACHE_LIFE);
  return listAllPublishedBowlProjections();
}

/** A published projection's matchups, or null (drafts never render). */
export async function getCachedPublishedBowlProjection(projectionId: string) {
  "use cache: remote";
  cacheTag(BOWLS_CACHE_TAG, bowlProjectionTag(projectionId));
  cacheLife(BOWLS_CACHE_LIFE);
  const detail = await getPublishedBowlProjection(projectionId);
  if (!detail) return null;
  // A season edit (a bowl's date or name) changes this projection too.
  cacheTag(bowlSeasonTag(detail.projection.sportSlug, detail.projection.year));
  return {
    projection: detail.projection,
    matchups: buildBowlMatchups(detail.games, detail.picks),
  };
}

/** Bylines from Sanity, by author id. Authors without a slug are left out. */
export async function getBowlAuthors(ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((id): id is string => !!id))];
  const authors = new Map<string, BowlAuthor>();
  if (wanted.length === 0) return authors;
  // Bylines are plain published text: never draft content or stega.
  const { data: rows } = await sanityFetchPage({
    query: authorsByIdQuery,
    params: { ids: wanted },
    perspective: "published",
    stega: false,
  });
  for (const row of rows) {
    if (row.slug && row.name) {
      authors.set(row._id, {
        id: row._id,
        name: row.name,
        slug: row.slug,
        image: row.image,
      });
    }
  }
  return authors;
}

async function seasonEditions(sport: string, year: number) {
  const published = await getCachedPublishedBowlEditions(sport, year);
  const all = [
    ...(published.official ? [published.official] : []),
    ...published.projections,
  ];
  const authors = await getBowlAuthors(all.map((row) => row.authorSanityId));
  return all.map(
    (row): BowlEdition => ({
      ...row,
      author: row.authorSanityId
        ? (authors.get(row.authorSanityId) ?? null)
        : null,
    }),
  );
}

async function pageFor(
  edition: BowlEdition,
  editions: BowlEdition[],
): Promise<BowlPageModel> {
  const previous = previousEdition(edition, editions);
  const [published, seasons, before] = await Promise.all([
    getCachedPublishedBowlProjection(edition.id),
    getCachedBowlSeasons(edition.sportSlug),
    previous ? getCachedPublishedBowlProjection(previous.id) : null,
  ]);
  if (!published) notFound();
  let changes: BowlPageModel["changes"] = null;
  if (previous && before) {
    const earlier = new Set(picksOf(before.matchups));
    changes = {
      since: previous,
      keys: picksOf(published.matchups).filter((key) => !earlier.has(key)),
    };
  }
  return {
    edition,
    matchups: published.matchups,
    editions,
    seasons,
    changes,
  };
}

/**
 * A season's page: the official lineup once published, else the newest
 * published projection. 404s when the season has none.
 */
export async function loadBowlSeasonPage(input: {
  sport: string;
  year: string;
}): Promise<BowlPageModel> {
  assertBowlSport(input.sport);
  const year = parseYear(input.year);
  if (year === null) notFound();
  const editions = await seasonEditions(input.sport, year);
  const featured = editions[0];
  if (!featured) notFound();
  return pageFor(featured, editions);
}

/** One writer's projection for a week. 404s unless it is published. */
export async function loadBowlProjectionPage(input: {
  sport: string;
  year: string;
  author: string;
  week: string;
}): Promise<BowlPageModel> {
  assertBowlSport(input.sport);
  const year = parseYear(input.year);
  const week = parseBowlWeek(input.week);
  if (year === null || week === null) notFound();
  const editions = await seasonEditions(input.sport, year);
  const edition = editions.find(
    (item) =>
      item.kind === "projection" &&
      item.weekNumber === week &&
      item.author?.slug === input.author,
  );
  if (!edition) notFound();
  return pageFor(edition, editions);
}

/** The sport's front door: the newest season's page. */
export async function loadLatestBowlPage(input: {
  sport: string;
}): Promise<BowlPageModel> {
  assertBowlSport(input.sport);
  const [latest] = await getCachedBowlSeasons(input.sport);
  if (latest === undefined) notFound();
  return loadBowlSeasonPage({ ...input, year: String(latest) });
}

/**
 * The canonical address of a season page: the newest season is what the
 * landing page shows, so it is the landing page; older seasons are their own.
 */
export function bowlSeasonPath(
  model: Pick<BowlPageModel, "edition" | "seasons">,
) {
  const paths = bowlPaths(model.edition.sportSlug, model.edition.year);
  return model.edition.year === model.seasons[0] ? paths.landing : paths.season;
}

/** The page's h1 and meta title. */
export function bowlTitle(edition: BowlEdition) {
  return edition.kind === "official"
    ? `${edition.year} College Football Bowl Schedule`
    : `${edition.year} Bowl Projections After Week ${edition.weekNumber}`;
}

export function bowlDescription(edition: BowlEdition) {
  return edition.kind === "official"
    ? `Every ${edition.year} college football bowl game and matchup, from Redshirt Sports.`
    : `${edition.author ? `${edition.author.name}'s` : "Our"} projected matchup for every ${edition.year} bowl game after Week ${edition.weekNumber}.`;
}
