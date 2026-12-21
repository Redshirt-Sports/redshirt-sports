import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { primaryDb as db } from "../client";
import type { PlayerSubmissionStatus } from "../portal/constants";
import {
  type SubmissionPayload,
  type Submitter,
  submissionPayloadSchema,
} from "../portal/submission";
import {
  highSchoolsTable,
  playerSportsTable,
  playerSubmissionsTable,
  schoolsTable,
  sportsTable,
  usersTable,
} from "../schema";
import { addPlayerFilmLocked } from "./player-film";
import { lockPlayer, PortalWriteError, requireActivePlayer } from "./players";

// The public submissions inbox. A reported move's details never touch the
// player tables: an editor reads it and enters the move themselves. Film is
// attached on accept: a "suggest film" link by `acceptFilmSubmission`, and the
// optional film link on a reported move by `reviewPlayerSubmission`.

/** Store a submission from the public form. Inputs are validated by the caller. */
export async function createPlayerSubmission(
  input: Submitter & { payload: SubmissionPayload },
) {
  const [row] = await db
    .insert(playerSubmissionsTable)
    .values({
      submitterRole: input.submitterRole,
      submitterName: input.submitterName,
      submitterEmail: input.submitterEmail,
      payload: input.payload,
    })
    .returning({ id: playerSubmissionsTable.id });
  if (!row) throw new Error("Submission insert returned no row.");
  return row;
}

/**
 * The schools a public form picked from our lists, as we have them: the form
 * sends only ids, so their names come from here, never from the browser.
 * Ids that aren't on file are left out. Read-only: a submission never adds
 * a school.
 */
export async function lookupSubmissionSchools(input: {
  schoolIds: string[];
  highSchoolId?: number;
}) {
  const ids = [...new Set(input.schoolIds)].slice(0, 4);
  const [schools, highSchools] = await Promise.all([
    ids.length > 0
      ? db
          .select({
            id: schoolsTable.id,
            name: sql<string>`coalesce(${schoolsTable.name}, ${schoolsTable.shortName})`,
          })
          .from(schoolsTable)
          .where(inArray(schoolsTable.id, ids))
      : [],
    input.highSchoolId
      ? db
          .select({ id: highSchoolsTable.id, name: highSchoolsTable.name })
          .from(highSchoolsTable)
          .where(eq(highSchoolsTable.id, input.highSchoolId))
      : [],
  ]);
  return {
    schools: new Map(
      schools
        .filter((school) => school.name)
        .map((school) => [school.id, school.name]),
    ),
    highSchool: highSchools[0] ?? null,
  };
}

const inboxColumns = {
  id: playerSubmissionsTable.id,
  status: playerSubmissionsTable.status,
  submitterRole: playerSubmissionsTable.submitterRole,
  submitterName: playerSubmissionsTable.submitterName,
  submitterEmail: playerSubmissionsTable.submitterEmail,
  payload: playerSubmissionsTable.payload,
  matchedPlayerId: playerSubmissionsTable.matchedPlayerId,
  reviewNote: playerSubmissionsTable.reviewNote,
  reviewedAt: playerSubmissionsTable.reviewedAt,
  createdAt: playerSubmissionsTable.createdAt,
};

interface InboxRow {
  id: number;
  status: string;
  submitterRole: string;
  submitterName: string | null;
  submitterEmail: string;
  payload: unknown;
  matchedPlayerId: number | null;
  reviewNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

/** A stored row with its payload parsed; null when the payload is unreadable. */
function toSubmission(row: InboxRow) {
  const parsed = submissionPayloadSchema.safeParse(row.payload);
  return {
    ...row,
    status: row.status as PlayerSubmissionStatus,
    payload: parsed.success ? parsed.data : null,
  };
}

export type PlayerSubmission = ReturnType<typeof toSubmission>;

export const SUBMISSIONS_PAGE_SIZE = 25;

/**
 * Submissions with a status, newest first, a page at a time (1-based), with
 * the total for page numbers. Ordered by id, which rises with time.
 */
export async function listPlayerSubmissions(input: {
  status: PlayerSubmissionStatus;
  page?: number;
}) {
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const where = eq(playerSubmissionsTable.status, input.status);
  const [rows, [total]] = await Promise.all([
    db
      .select({
        ...inboxColumns,
        reviewer: sql<
          string | null
        >`nullif(trim(${usersTable.firstName} || ' ' || ${usersTable.lastName}), '')`,
      })
      .from(playerSubmissionsTable)
      .leftJoin(
        usersTable,
        eq(usersTable.id, playerSubmissionsTable.reviewedByUserId),
      )
      .where(where)
      .orderBy(desc(playerSubmissionsTable.id))
      .limit(SUBMISSIONS_PAGE_SIZE)
      .offset((page - 1) * SUBMISSIONS_PAGE_SIZE),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(playerSubmissionsTable)
      .where(where),
  ]);
  return {
    submissions: rows.map(({ reviewer, ...row }) => ({
      ...toSubmission(row),
      reviewer,
    })),
    total: Number(total?.count ?? 0),
    page,
    pageSize: SUBMISSIONS_PAGE_SIZE,
  };
}

/** How many submissions have each status, for the inbox tabs. */
export async function countPlayerSubmissionsByStatus() {
  const rows = await db
    .select({
      status: playerSubmissionsTable.status,
      count: sql<number>`count(*)::int`,
    })
    .from(playerSubmissionsTable)
    .groupBy(playerSubmissionsTable.status);
  return Object.fromEntries(
    rows.map((row) => [row.status, Number(row.count)]),
  ) as Partial<Record<PlayerSubmissionStatus, number>>;
}

export async function getPlayerSubmission(id: number) {
  const [row] = await db
    .select(inboxColumns)
    .from(playerSubmissionsTable)
    .where(eq(playerSubmissionsTable.id, id));
  return row ? toSubmission(row) : null;
}

/** How many are waiting, for the inbox badge. */
export async function countNewPlayerSubmissions() {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(playerSubmissionsTable)
    .where(eq(playerSubmissionsTable.status, "new"));
  return Number(row?.count ?? 0);
}

/** What happened to a reported move's film link when it was accepted. */
export type MoveFilmOutcome =
  | { status: "added" }
  | { status: "already_had" }
  | { status: "not_added"; reason: string };

/** The title and kind a reported move's film gets: the form asks for neither. */
const MOVE_FILM = { title: "Highlights", kind: "highlights" } as const;

/**
 * Record what an editor decided. `matchedPlayerId` ties an accepted
 * submission to the player it was entered for. Accepting a reported move
 * that carries a film link also adds that link to the player, in the same
 * transaction; a film problem never blocks the accept, it's reported in
 * `film`. Returns null for an unknown id.
 */
export async function reviewPlayerSubmission(input: {
  id: number;
  status: Exclude<PlayerSubmissionStatus, "new">;
  matchedPlayerId?: number | null;
  reviewNote?: string | null;
  reviewerUserId?: string | null;
}): Promise<{ film: MoveFilmOutcome | null } | null> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(playerSubmissionsTable)
      .set({
        status: input.status,
        matchedPlayerId: input.matchedPlayerId ?? null,
        reviewNote: input.reviewNote ?? null,
        reviewedByUserId: input.reviewerUserId ?? null,
        reviewedAt: new Date(),
      })
      .where(eq(playerSubmissionsTable.id, input.id))
      .returning({ payload: playerSubmissionsTable.payload });
    const [row] = updated;
    if (!row) return null;
    const parsed = submissionPayloadSchema.safeParse(row.payload);
    const playerId = input.matchedPlayerId;
    if (
      input.status !== "accepted" ||
      !playerId ||
      !parsed.success ||
      parsed.data.type !== "move" ||
      !parsed.data.filmUrl
    ) {
      return { film: null };
    }
    const move = parsed.data;
    await lockPlayer(tx, playerId);
    const [sport] = await tx
      .select({ id: playerSportsTable.id })
      .from(playerSportsTable)
      .innerJoin(sportsTable, eq(sportsTable.id, playerSportsTable.sportId))
      .where(
        and(
          eq(playerSportsTable.playerId, playerId),
          eq(sportsTable.slug, move.sportSlug),
        ),
      );
    if (!sport) {
      return {
        film: {
          status: "not_added",
          reason: `the player has no ${move.sportSlug} record`,
        },
      };
    }
    try {
      // A savepoint, so a refused link leaves the accept itself intact.
      await tx.transaction((inner) =>
        addPlayerFilmLocked(inner, {
          playerId,
          playerSportId: sport.id,
          url: move.filmUrl as string,
          ...MOVE_FILM,
          actorUserId: input.reviewerUserId,
        }),
      );
      return { film: { status: "added" } };
    } catch (error) {
      if (!(error instanceof PortalWriteError)) throw error;
      return {
        film:
          error.code === "film_exists"
            ? { status: "already_had" }
            : { status: "not_added", reason: error.message },
      };
    }
  });
}

/**
 * Attach a suggested film link to its player and mark the submission
 * accepted, together. A link the player already has just closes the
 * submission. Refused unless the submission is new and is film.
 */
export async function acceptFilmSubmission(input: {
  id: number;
  reviewerUserId?: string | null;
}) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        status: playerSubmissionsTable.status,
        payload: playerSubmissionsTable.payload,
      })
      .from(playerSubmissionsTable)
      .where(eq(playerSubmissionsTable.id, input.id))
      .for("update");
    const parsed = submissionPayloadSchema.safeParse(row?.payload);
    if (!row || !parsed.success || parsed.data.type !== "film") {
      throw new PortalWriteError(
        "invalid_film",
        "That submission isn't a film link.",
      );
    }
    if (row.status !== "new") {
      throw new PortalWriteError(
        "invalid_film",
        "That submission was already reviewed.",
      );
    }
    const film = parsed.data;
    await lockPlayer(tx, film.playerId);
    await requireActivePlayer(tx, film.playerId);
    const [sport] = await tx
      .select({ id: playerSportsTable.id })
      .from(playerSportsTable)
      .innerJoin(sportsTable, eq(sportsTable.id, playerSportsTable.sportId))
      .where(
        and(
          eq(playerSportsTable.playerId, film.playerId),
          eq(sportsTable.slug, film.sportSlug),
        ),
      );
    if (!sport) {
      throw new PortalWriteError(
        "invalid_film",
        "The player no longer plays that sport here.",
      );
    }
    let added = true;
    try {
      await addPlayerFilmLocked(tx, {
        playerId: film.playerId,
        playerSportId: sport.id,
        url: film.url,
        title: film.title,
        kind: film.kind,
        postedOn: film.postedOn ?? null,
        actorUserId: input.reviewerUserId,
      });
    } catch (error) {
      if (
        !(error instanceof PortalWriteError && error.code === "film_exists")
      ) {
        throw error;
      }
      added = false;
    }
    await tx
      .update(playerSubmissionsTable)
      .set({
        status: "accepted",
        matchedPlayerId: film.playerId,
        reviewedByUserId: input.reviewerUserId ?? null,
        reviewedAt: new Date(),
      })
      .where(eq(playerSubmissionsTable.id, input.id));
    return { playerId: film.playerId, added };
  });
}
