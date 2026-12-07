import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import {
  type BowlPick,
  type BowlPlayoffRound,
  type BowlProjectionKind,
  type BowlProjectionStatus,
  type BowlSeasonGame,
  type BowlSide,
  type BowlTeam,
  bowlGamesForKind,
  isBowlPlayoffRound,
} from "../bowl-projections";
import { primaryDb as db } from "../client";
import {
  bowlProjectionPicksTable,
  bowlProjectionsTable,
  bowlSeasonGamesTable,
  conferencesTable,
  divisionsTable,
  schoolConferenceAffiliationsTable,
  schoolsTable,
  seasonsTable,
  sportsTable,
  weeksTable,
} from "../schema";
import { schoolLogoImage } from "./rankings";

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class BowlInputError extends Error {}

export type BowlProjectionSummary = {
  id: string;
  kind: BowlProjectionKind;
  status: BowlProjectionStatus;
  sportId: string;
  sportSlug: string;
  seasonId: string;
  year: number;
  weekId: string | null;
  weekNumber: number | null;
  authorSanityId: string | null;
  createdByUserId: string | null;
  articleUrl: string | null;
  publicNote: string | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
};

export type BowlProjectionDetail = {
  projection: BowlProjectionSummary;
  games: BowlSeasonGame[];
  picks: BowlPick[];
};

const summaryColumns = {
  id: bowlProjectionsTable.id,
  kind: sql<BowlProjectionKind>`${bowlProjectionsTable.kind}`,
  status: sql<BowlProjectionStatus>`${bowlProjectionsTable.status}`,
  sportId: seasonsTable.sportId,
  sportSlug: sportsTable.slug,
  seasonId: bowlProjectionsTable.seasonId,
  year: seasonsTable.year,
  weekId: bowlProjectionsTable.weekId,
  weekNumber: weeksTable.number,
  authorSanityId: bowlProjectionsTable.authorSanityId,
  createdByUserId: bowlProjectionsTable.createdByUserId,
  articleUrl: bowlProjectionsTable.articleUrl,
  publicNote: bowlProjectionsTable.publicNote,
  publishedAt: bowlProjectionsTable.publishedAt,
  updatedAt: bowlProjectionsTable.updatedAt,
};

function summaries() {
  return db
    .select(summaryColumns)
    .from(bowlProjectionsTable)
    .innerJoin(seasonsTable, eq(bowlProjectionsTable.seasonId, seasonsTable.id))
    .innerJoin(sportsTable, eq(seasonsTable.sportId, sportsTable.id))
    .leftJoin(weeksTable, eq(bowlProjectionsTable.weekId, weeksTable.id))
    .$dynamic();
}

const gameColumns = {
  id: bowlSeasonGamesTable.id,
  bowlSanityId: bowlSeasonGamesTable.bowlSanityId,
  name: bowlSeasonGamesTable.name,
  shortName: bowlSeasonGamesTable.shortName,
  slug: bowlSeasonGamesTable.slug,
  logo: bowlSeasonGamesTable.logo,
  siteLabel: bowlSeasonGamesTable.siteLabel,
  kickoffAt: bowlSeasonGamesTable.kickoffAt,
  kickoffTimeTba: bowlSeasonGamesTable.kickoffTimeTba,
  tieIns: bowlSeasonGamesTable.tieIns,
  playoffRound: sql<BowlPlayoffRound | null>`${bowlSeasonGamesTable.playoffRound}`,
};

/** A season's bowls, in no particular order (see `compareBowlGames`). */
export async function listBowlSeasonGames(
  seasonId: string,
): Promise<BowlSeasonGame[]> {
  return db
    .select(gameColumns)
    .from(bowlSeasonGamesTable)
    .where(eq(bowlSeasonGamesTable.seasonId, seasonId));
}

export type BowlSetupInput = {
  bowlSanityId: string;
  name: string;
  shortName: string;
  slug: string;
  logo: unknown;
  siteLabel: string | null;
  tieIns: string[];
};

/**
 * Adds bowls to a season's list. A bowl already on it keeps the name and
 * logo it was set up with: that copy is the season's record of the bowl.
 * Returns how many were added.
 */
export async function addBowlSeasonGames(
  seasonId: string,
  bowls: BowlSetupInput[],
): Promise<number> {
  if (bowls.length === 0) return 0;
  const added = await db
    .insert(bowlSeasonGamesTable)
    .values(bowls.map((bowl) => ({ seasonId, ...bowl })))
    .onConflictDoNothing()
    .returning({ id: bowlSeasonGamesTable.id });
  return added.length;
}

/** Edits a bowl's details for one season only. */
export async function updateBowlSeasonGame({
  id,
  name,
  shortName,
  siteLabel,
  kickoffAt,
  kickoffTimeTba,
  playoffRound,
}: {
  id: string;
  name: string;
  shortName: string;
  siteLabel: string | null;
  kickoffAt: Date | null;
  kickoffTimeTba: boolean;
  playoffRound: BowlPlayoffRound | null;
}) {
  if (!name.trim() || !shortName.trim()) {
    throw new BowlInputError("A bowl needs a name and a short name");
  }
  if (playoffRound !== null && !isBowlPlayoffRound(playoffRound)) {
    throw new BowlInputError("That isn't a playoff round");
  }
  const [row] = await db
    .update(bowlSeasonGamesTable)
    .set({
      name: name.trim(),
      shortName: shortName.trim(),
      siteLabel,
      kickoffAt,
      kickoffTimeTba: kickoffAt !== null && kickoffTimeTba,
      playoffRound,
      updatedAt: sql`now()`,
    })
    .where(eq(bowlSeasonGamesTable.id, id))
    .returning({ seasonId: bowlSeasonGamesTable.seasonId });
  if (!row) throw new BowlInputError("Bowl not found");
  return row;
}

/**
 * Takes a bowl off a season's list, along with every pick for it. Refused
 * while a published projection has a team in it.
 */
export async function removeBowlSeasonGame(id: string) {
  return db.transaction(async (tx) => {
    const [published] = await tx
      .select({ id: bowlProjectionPicksTable.id })
      .from(bowlProjectionPicksTable)
      .innerJoin(
        bowlProjectionsTable,
        eq(bowlProjectionPicksTable.projectionId, bowlProjectionsTable.id),
      )
      .where(
        and(
          eq(bowlProjectionPicksTable.seasonGameId, id),
          eq(bowlProjectionsTable.status, "published"),
        ),
      )
      .limit(1);
    if (published) {
      throw new BowlInputError(
        "A published projection has teams in this bowl. Clear them first.",
      );
    }
    const [row] = await tx
      .delete(bowlSeasonGamesTable)
      .where(eq(bowlSeasonGamesTable.id, id))
      .returning({ seasonId: bowlSeasonGamesTable.seasonId });
    if (!row) throw new BowlInputError("Bowl not found");
    return row;
  });
}

/**
 * Schools an editor can put in a bowl: the sport's Division I schools (FBS
 * and FCS, so the Celebration Bowl's MEAC and SWAC teams are there too),
 * with their conference for the picker.
 */
export async function listBowlSchoolOptions(sportId: string) {
  return db
    .selectDistinctOn([schoolsTable.shortName, schoolsTable.id], {
      id: schoolsTable.id,
      name: schoolsTable.name,
      shortName: schoolsTable.shortName,
      conference: sql<
        string | null
      >`coalesce(${conferencesTable.shortName}, ${conferencesTable.name})`,
    })
    .from(schoolConferenceAffiliationsTable)
    .innerJoin(
      conferencesTable,
      eq(schoolConferenceAffiliationsTable.conferenceId, conferencesTable.id),
    )
    .innerJoin(
      divisionsTable,
      eq(conferencesTable.divisionId, divisionsTable.id),
    )
    .innerJoin(
      schoolsTable,
      eq(schoolConferenceAffiliationsTable.schoolId, schoolsTable.id),
    )
    .where(
      and(
        eq(schoolConferenceAffiliationsTable.sportId, sportId),
        eq(divisionsTable.slug, "d1"),
        sql`${schoolsTable.name} is not null`,
      ),
    )
    .orderBy(asc(schoolsTable.shortName), asc(schoolsTable.id));
}

/** Every projection, newest season and week first, for the admin list. */
export async function listBowlProjections() {
  return summaries().orderBy(
    desc(seasonsTable.year),
    asc(bowlProjectionsTable.kind),
    desc(weeksTable.number),
    asc(bowlProjectionsTable.createdAt),
  );
}

export async function getBowlProjectionSummary(projectionId: string) {
  const [row] = await summaries()
    .where(eq(bowlProjectionsTable.id, projectionId))
    .limit(1);
  return row ?? null;
}

const replacedSchools = alias(schoolsTable, "replaced_schools");

function teamOf(row: {
  schoolId: string | null;
  name: string | null;
  shortName: string | null;
  abbreviation: string | null;
  slug: string | null;
  image: unknown;
}): BowlTeam | null {
  if (!row.schoolId) return null;
  return {
    schoolId: row.schoolId,
    name: row.name,
    shortName: row.shortName,
    abbreviation: row.abbreviation,
    slug: row.slug,
    image: row.image,
  };
}

/** Picks for several projections at once, keyed by projection id. */
async function picksFor(projectionIds: string[]) {
  const byProjection = new Map<string, BowlPick[]>();
  if (projectionIds.length === 0) return byProjection;
  const rows = await db
    .select({
      projectionId: bowlProjectionPicksTable.projectionId,
      seasonGameId: bowlProjectionPicksTable.seasonGameId,
      side: sql<BowlSide>`${bowlProjectionPicksTable.side}`,
      schoolId: schoolsTable.id,
      name: schoolsTable.name,
      shortName: schoolsTable.shortName,
      abbreviation: schoolsTable.abbreviation,
      slug: schoolsTable.slug,
      image: schoolLogoImage,
      replacedId: replacedSchools.id,
      replacedName: replacedSchools.name,
      replacedShortName: replacedSchools.shortName,
      replacedAbbreviation: replacedSchools.abbreviation,
      replacedSlug: replacedSchools.slug,
    })
    .from(bowlProjectionPicksTable)
    .innerJoin(
      schoolsTable,
      eq(bowlProjectionPicksTable.schoolId, schoolsTable.id),
    )
    .leftJoin(
      replacedSchools,
      eq(bowlProjectionPicksTable.replacesSchoolId, replacedSchools.id),
    )
    .where(inArray(bowlProjectionPicksTable.projectionId, projectionIds));
  for (const row of rows) {
    const list = byProjection.get(row.projectionId) ?? [];
    list.push({
      seasonGameId: row.seasonGameId,
      side: row.side,
      team: teamOf(row)!,
      replaces: teamOf({
        schoolId: row.replacedId,
        name: row.replacedName,
        shortName: row.replacedShortName,
        abbreviation: row.replacedAbbreviation,
        slug: row.replacedSlug,
        // Only the name shows for a team that declined.
        image: null,
      }),
    });
    byProjection.set(row.projectionId, list);
  }
  return byProjection;
}

/** A projection with its season's bowls and its picks. */
export async function getBowlProjection(
  projectionId: string,
): Promise<BowlProjectionDetail | null> {
  const projection = await getBowlProjectionSummary(projectionId);
  if (!projection) return null;
  const [games, picks] = await Promise.all([
    listBowlSeasonGames(projection.seasonId),
    picksFor([projection.id]),
  ]);
  const covered = bowlGamesForKind(games, projection.kind);
  const coveredIds = new Set(covered.map((game) => game.id));
  return {
    projection,
    games: covered,
    picks: (picks.get(projection.id) ?? []).filter((pick) =>
      coveredIds.has(pick.seasonGameId),
    ),
  };
}

/**
 * Starts a writer's projection for a week, or the season's official lineup.
 * Copies the picks of `copyFrom` (a projection of the same season) so a new
 * week starts from an earlier one.
 */
export async function createBowlProjection({
  seasonId,
  kind,
  weekId,
  authorSanityId,
  createdByUserId,
  copyFrom,
}: {
  seasonId: string;
  kind: BowlProjectionKind;
  weekId: string | null;
  authorSanityId: string | null;
  createdByUserId: string | null;
  copyFrom?: string | null;
}) {
  if (kind === "projection" && (!weekId || !authorSanityId)) {
    throw new BowlInputError("A projection needs a week and a writer");
  }
  if (kind === "official" && (weekId || authorSanityId)) {
    throw new BowlInputError("The official lineup has no week or writer");
  }

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(bowlProjectionsTable)
      .values({
        seasonId,
        kind,
        weekId,
        authorSanityId,
        createdByUserId,
        status: "draft",
      })
      .onConflictDoNothing()
      .returning({ id: bowlProjectionsTable.id });
    if (!created) {
      throw new BowlInputError(
        kind === "projection"
          ? "That writer already has a projection for that week"
          : "This season already has an official lineup",
      );
    }

    if (copyFrom) {
      const [source] = await tx
        .select({ seasonId: bowlProjectionsTable.seasonId })
        .from(bowlProjectionsTable)
        .where(eq(bowlProjectionsTable.id, copyFrom))
        .limit(1);
      if (source?.seasonId !== seasonId) {
        throw new BowlInputError("Copy from a projection of the same season");
      }
      await tx.execute(sql`
        insert into ${bowlProjectionPicksTable} (id, projection_id, season_game_id, side, school_id, replaces_school_id)
        select gen_random_uuid()::text, ${created.id}, season_game_id, side, school_id, replaces_school_id
        from ${bowlProjectionPicksTable}
        where projection_id = ${copyFrom}
      `);
    }

    return created.id;
  });
}

async function lockProjection(tx: DbTransaction, projectionId: string) {
  const [row] = await tx
    .select({
      seasonId: bowlProjectionsTable.seasonId,
      kind: sql<BowlProjectionKind>`${bowlProjectionsTable.kind}`,
    })
    .from(bowlProjectionsTable)
    .where(eq(bowlProjectionsTable.id, projectionId))
    .for("update")
    .limit(1);
  if (!row) throw new BowlInputError("Projection not found");
  return row;
}

async function touchProjection(tx: DbTransaction, projectionId: string) {
  await tx
    .update(bowlProjectionsTable)
    .set({ updatedAt: sql`now()` })
    .where(eq(bowlProjectionsTable.id, projectionId));
}

/**
 * Puts a school on one side of a bowl, or clears the side when `schoolId` is
 * null. A school already in another bowl of the projection trades places
 * with the side's current school (each keeps its own "replaces"). Returns the
 * bowl it swapped with, if any.
 */
export async function setBowlPick({
  projectionId,
  seasonGameId,
  side,
  schoolId,
  replacesSchoolId,
}: {
  projectionId: string;
  seasonGameId: string;
  side: BowlSide;
  schoolId: string | null;
  replacesSchoolId: string | null;
}): Promise<{ swappedWith: string | null }> {
  if (schoolId && replacesSchoolId === schoolId) {
    throw new BowlInputError("A team can't replace itself");
  }
  return db.transaction(async (tx) => {
    const { seasonId, kind } = await lockProjection(tx, projectionId);
    const [game] = await tx
      .select({
        seasonId: bowlSeasonGamesTable.seasonId,
        playoffRound: gameColumns.playoffRound,
      })
      .from(bowlSeasonGamesTable)
      .where(eq(bowlSeasonGamesTable.id, seasonGameId))
      .limit(1);
    if (game?.seasonId !== seasonId) {
      throw new BowlInputError("That bowl isn't on this season's list");
    }
    if (bowlGamesForKind([game], kind).length === 0) {
      throw new BowlInputError(
        "Playoff bowls are projected in the playoff bracket",
      );
    }

    const rows = await tx
      .select()
      .from(bowlProjectionPicksTable)
      .where(eq(bowlProjectionPicksTable.projectionId, projectionId));
    const current =
      rows.find(
        (row) => row.seasonGameId === seasonGameId && row.side === side,
      ) ?? null;
    const elsewhere =
      schoolId === null
        ? null
        : (rows.find((row) => row.schoolId === schoolId && row !== current) ??
          null);

    // Delete before insert so the per-projection school uniqueness never trips.
    for (const row of [current, elsewhere]) {
      if (row) {
        await tx
          .delete(bowlProjectionPicksTable)
          .where(eq(bowlProjectionPicksTable.id, row.id));
      }
    }
    if (elsewhere && current) {
      await tx.insert(bowlProjectionPicksTable).values({
        projectionId,
        seasonGameId: elsewhere.seasonGameId,
        side: elsewhere.side,
        schoolId: current.schoolId,
        replacesSchoolId: current.replacesSchoolId,
      });
    }
    if (schoolId) {
      await tx.insert(bowlProjectionPicksTable).values({
        projectionId,
        seasonGameId,
        side,
        schoolId,
        replacesSchoolId,
      });
    }

    await touchProjection(tx, projectionId);
    return { swappedWith: elsewhere?.seasonGameId ?? null };
  });
}

export async function updateBowlProjectionDetails({
  projectionId,
  articleUrl,
  publicNote,
}: {
  projectionId: string;
  articleUrl: string | null;
  publicNote: string | null;
}) {
  if (articleUrl && !/^https?:\/\//.test(articleUrl)) {
    throw new BowlInputError("The article link must start with http(s)://");
  }
  await db
    .update(bowlProjectionsTable)
    .set({ articleUrl, publicNote, updatedAt: sql`now()` })
    .where(eq(bowlProjectionsTable.id, projectionId));
}

/** Publishing keeps the first publish time; unpublishing clears it. */
export async function setBowlProjectionStatus({
  projectionId,
  status,
  userId,
}: {
  projectionId: string;
  status: BowlProjectionStatus;
  userId: string | null;
}) {
  await db
    .update(bowlProjectionsTable)
    .set(
      status === "published"
        ? {
            status,
            publishedAt: sql`coalesce(${bowlProjectionsTable.publishedAt}, now())`,
            publishedByUserId: userId,
            updatedAt: sql`now()`,
          }
        : {
            status,
            publishedAt: null,
            publishedByUserId: null,
            updatedAt: sql`now()`,
          },
    )
    .where(eq(bowlProjectionsTable.id, projectionId));
}

/** Drafts only: a published projection may be embedded in an article. */
export async function deleteDraftBowlProjection(projectionId: string) {
  const deleted = await db
    .delete(bowlProjectionsTable)
    .where(
      and(
        eq(bowlProjectionsTable.id, projectionId),
        eq(bowlProjectionsTable.status, "draft"),
      ),
    )
    .returning({ id: bowlProjectionsTable.id });
  if (deleted.length === 0) {
    throw new BowlInputError("Only an unpublished projection can be deleted");
  }
}

/**
 * A season's published projections, newest week first, and the official
 * lineup if published.
 */
export async function getPublishedBowlProjections({
  sportSlug,
  year,
}: {
  sportSlug: string;
  year: number;
}) {
  const rows = await summaries()
    .where(
      and(
        eq(sportsTable.slug, sportSlug),
        eq(seasonsTable.year, year),
        eq(bowlProjectionsTable.status, "published"),
      ),
    )
    .orderBy(desc(weeksTable.number), desc(bowlProjectionsTable.publishedAt));
  return {
    official: rows.find((row) => row.kind === "official") ?? null,
    projections: rows.filter((row) => row.kind === "projection"),
  };
}

/** A published projection with its bowls and picks; null for a draft. */
export async function getPublishedBowlProjection(projectionId: string) {
  const detail = await getBowlProjection(projectionId);
  return detail?.projection.status === "published" ? detail : null;
}

/** Seasons with at least one published projection, newest first. */
export async function listPublishedBowlSeasons(sportSlug: string) {
  const rows = await db
    .selectDistinct({ year: seasonsTable.year })
    .from(bowlProjectionsTable)
    .innerJoin(seasonsTable, eq(bowlProjectionsTable.seasonId, seasonsTable.id))
    .innerJoin(sportsTable, eq(seasonsTable.sportId, sportsTable.id))
    .where(
      and(
        eq(sportsTable.slug, sportSlug),
        eq(bowlProjectionsTable.status, "published"),
      ),
    )
    .orderBy(desc(seasonsTable.year));
  return rows.map((row) => row.year);
}

/** Every published projection, for the sitemap. */
export async function listAllPublishedBowlProjections() {
  return summaries()
    .where(eq(bowlProjectionsTable.status, "published"))
    .orderBy(desc(seasonsTable.year), desc(weeksTable.number));
}
