import {
  autodraftPick,
  autodraftPositions,
  draftRounds,
  pickFor,
} from "@redshirt-sports/fantasy/draft";
import type { LeagueSettings } from "@redshirt-sports/fantasy/league";
import {
  type FantasyPosition,
  type LineupSlot,
  openSlotFor,
} from "@redshirt-sports/fantasy/roster";
import { and, asc, eq, inArray, lte, notExists, or, sql } from "drizzle-orm";

import { primaryDb as db } from "../client";
import {
  athletesTable,
  fantasyDraftPicksTable,
  fantasyDraftQueueTable,
  fantasyDraftsTable,
  fantasyLeaguesTable,
  fantasyRosterEntriesTable,
  fantasyTeamsTable,
  schoolsTable,
} from "../schema";
import {
  type AvailableAthlete,
  listAvailableAthletes,
  rankingSeasonId,
  rosterableAthlete,
} from "./athletes";
import { notifyTeams } from "./notifications";
import {
  FantasyError,
  leagueLockKey,
  lock,
  parseSettings,
  type SchoolLogo,
  schoolLogoColumns,
  type Tx,
} from "./shared";

type DraftTeam = {
  id: string;
  userId: string;
  name: string;
  draftPosition: number | null;
  autodraft: boolean;
};

type DraftState = {
  id: string;
  status: string;
  startsAt: Date | null;
  currentPick: number;
  pickDeadline: Date | null;
  completedAt: Date | null;
};

type DraftContext = {
  leagueId: string;
  leagueName: string;
  seasonId: string;
  commissionerUserId: string;
  settings: LeagueSettings;
  rounds: number;
  teams: DraftTeam[];
  draft: DraftState;
};

async function loadDraft(
  tx: Tx | typeof db,
  leagueId: string,
): Promise<DraftContext | null> {
  const [row] = await tx
    .select({
      leagueName: fantasyLeaguesTable.name,
      seasonId: fantasyLeaguesTable.seasonId,
      commissionerUserId: fantasyLeaguesTable.commissionerUserId,
      settings: fantasyLeaguesTable.settings,
      id: fantasyDraftsTable.id,
      status: fantasyDraftsTable.status,
      startsAt: fantasyDraftsTable.startsAt,
      currentPick: fantasyDraftsTable.currentPick,
      pickDeadline: fantasyDraftsTable.pickDeadline,
      completedAt: fantasyDraftsTable.completedAt,
    })
    .from(fantasyDraftsTable)
    .innerJoin(
      fantasyLeaguesTable,
      eq(fantasyLeaguesTable.id, fantasyDraftsTable.leagueId),
    )
    .where(eq(fantasyDraftsTable.leagueId, leagueId));
  if (!row) return null;
  const teams = await tx
    .select({
      id: fantasyTeamsTable.id,
      userId: fantasyTeamsTable.userId,
      name: fantasyTeamsTable.name,
      draftPosition: fantasyTeamsTable.draftPosition,
      autodraft: fantasyTeamsTable.autodraft,
    })
    .from(fantasyTeamsTable)
    .where(eq(fantasyTeamsTable.leagueId, leagueId))
    .orderBy(asc(fantasyTeamsTable.draftPosition));
  const settings = parseSettings(row.settings);
  return {
    leagueId,
    leagueName: row.leagueName,
    seasonId: row.seasonId,
    commissionerUserId: row.commissionerUserId,
    settings,
    rounds: draftRounds(settings.rosterSlots),
    teams,
    draft: {
      id: row.id,
      status: row.status,
      startsAt: row.startsAt,
      currentPick: row.currentPick,
      pickDeadline: row.pickDeadline,
      completedAt: row.completedAt,
    },
  };
}

const seconds = (n: number) => n * 1000;

function onClock(ctx: DraftContext) {
  const slot = pickFor(ctx.teams.length, ctx.rounds, ctx.draft.currentPick);
  return slot ? { slot, team: ctx.teams[slot.teamIndex]! } : null;
}

/** The team's roster slots and drafted positions, in pick order. */
async function teamRoster(tx: Tx, leagueId: string, teamId: string) {
  const rows = await tx
    .select({
      slot: fantasyRosterEntriesTable.slot,
      position: athletesTable.fantasyPosition,
    })
    .from(fantasyRosterEntriesTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyRosterEntriesTable.athleteId),
    )
    .where(
      and(
        eq(fantasyRosterEntriesTable.leagueId, leagueId),
        eq(fantasyRosterEntriesTable.teamId, teamId),
      ),
    )
    .orderBy(asc(fantasyRosterEntriesTable.createdAt));
  return {
    slots: rows.map((row) => row.slot as LineupSlot),
    positions: rows.map((row) => row.position as FantasyPosition),
  };
}

async function recordPick(
  tx: Tx,
  ctx: DraftContext,
  team: DraftTeam,
  athlete: { id: string; name: string; position: FantasyPosition },
  isAuto: boolean,
) {
  const roster = await teamRoster(tx, ctx.leagueId, team.id);
  const slot = openSlotFor(
    ctx.settings.rosterSlots,
    roster.slots,
    athlete.position,
  );
  if (!slot) {
    throw new FantasyError(
      "no_room",
      `Your roster has no room for another ${athlete.position}.`,
    );
  }
  const [pick] = await tx
    .insert(fantasyDraftPicksTable)
    .values({
      draftId: ctx.draft.id,
      overall: ctx.draft.currentPick,
      round: Math.ceil(ctx.draft.currentPick / ctx.teams.length),
      teamId: team.id,
      athleteId: athlete.id,
      isAuto,
    })
    .onConflictDoNothing()
    .returning({ id: fantasyDraftPicksTable.id });
  if (!pick) {
    throw new FantasyError("unavailable", `${athlete.name} is already taken.`);
  }
  await tx.insert(fantasyRosterEntriesTable).values({
    leagueId: ctx.leagueId,
    teamId: team.id,
    athleteId: athlete.id,
    slot,
  });
  ctx.draft.currentPick += 1;
}

/**
 * Autodraft: the team's queue first, then the best ranked athlete at a
 * position the team still needs.
 */
async function autopick(tx: Tx, ctx: DraftContext, team: DraftTeam) {
  const roster = await teamRoster(tx, ctx.leagueId, team.id);
  const allowed = autodraftPositions(
    ctx.settings.rosterSlots,
    roster.positions,
    ctx.rounds - roster.positions.length,
  );
  const queue = await tx
    .select({
      athleteId: fantasyDraftQueueTable.athleteId,
      position: athletesTable.fantasyPosition,
    })
    .from(fantasyDraftQueueTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyDraftQueueTable.athleteId),
    )
    .where(
      and(
        eq(fantasyDraftQueueTable.teamId, team.id),
        notExists(
          tx
            .select({ one: sql`1` })
            .from(fantasyRosterEntriesTable)
            .where(
              and(
                eq(fantasyRosterEntriesTable.leagueId, ctx.leagueId),
                eq(
                  fantasyRosterEntriesTable.athleteId,
                  fantasyDraftQueueTable.athleteId,
                ),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(fantasyDraftQueueTable.rank));
  const rankingSeason = await rankingSeasonId(tx, ctx.seasonId);
  const ranked = await listAvailableAthletes(tx, {
    leagueId: ctx.leagueId,
    pointsSeasonId: rankingSeason,
    preset: ctx.settings.scoringPreset,
    positions: [...allowed],
    limit: 1,
  });
  const positions = new Map<string, string | null>([
    ...queue.map((row) => [row.athleteId, row.position] as const),
    ...ranked.map((row) => [row.athleteId, row.position] as const),
  ]);
  const choice = autodraftPick(
    queue.map((row) => row.athleteId),
    ranked.map((row) => row.athleteId),
    new Set(),
    (athleteId) => allowed.has(positions.get(athleteId) as FantasyPosition),
  );
  // Nothing at a needed position is left: take anyone who fits.
  const fallback = choice
    ? null
    : (
        await listAvailableAthletes(tx, {
          leagueId: ctx.leagueId,
          pointsSeasonId: rankingSeason,
          preset: ctx.settings.scoringPreset,
          limit: 50,
        })
      ).find(
        (athlete) =>
          openSlotFor(
            ctx.settings.rosterSlots,
            roster.slots,
            athlete.position,
          ) !== null,
      );
  const athleteId = choice ?? fallback?.athleteId;
  if (!athleteId) throw new Error("No athlete left to draft.");
  const athlete = await rosterableAthlete(tx, ctx.leagueId, athleteId);
  await recordPick(tx, ctx, team, athlete!, true);
}

/**
 * Run the clock up to `now`, as if it never stopped: a scheduled draft goes
 * live at its start time, a pick past its deadline is made for the team (which
 * then stays on autodraft), and teams on autodraft pick the moment they're up.
 */
async function runClock(tx: Tx, ctx: DraftContext, now: Date) {
  const { draft } = ctx;
  const pickMs = seconds(ctx.settings.pickSeconds);
  if (draft.status === "scheduled") {
    if (!draft.startsAt || draft.startsAt > now) return;
    draft.status = "live";
    draft.pickDeadline = new Date(draft.startsAt.getTime() + pickMs);
  }
  while (draft.status === "live") {
    const up = onClock(ctx);
    if (!up) {
      draft.status = "complete";
      draft.pickDeadline = null;
      draft.completedAt = now;
      break;
    }
    const deadline = draft.pickDeadline ?? new Date(now.getTime() + pickMs);
    // When this pick's clock started.
    const clockStart = new Date(deadline.getTime() - pickMs);
    if (up.team.autodraft) {
      // An autodrafting team picks the moment its clock starts, so the next
      // team's clock starts then too.
      await autopick(tx, ctx, up.team);
      draft.pickDeadline = new Date(clockStart.getTime() + pickMs);
      continue;
    }
    if (deadline > now) break;
    await autopick(tx, ctx, up.team);
    up.team.autodraft = true;
    await tx
      .update(fantasyTeamsTable)
      .set({ autodraft: true, updatedAt: sql`now()` })
      .where(eq(fantasyTeamsTable.id, up.team.id));
    draft.pickDeadline = new Date(deadline.getTime() + pickMs);
  }
}

async function saveDraft(tx: Tx, ctx: DraftContext) {
  const { draft } = ctx;
  await tx
    .update(fantasyDraftsTable)
    .set({
      status: draft.status,
      currentPick: draft.currentPick,
      pickDeadline: draft.pickDeadline,
      completedAt: draft.completedAt,
      updatedAt: sql`now()`,
    })
    .where(eq(fantasyDraftsTable.id, draft.id));
  if (draft.status === "complete") {
    const started = await tx
      .update(fantasyLeaguesTable)
      .set({ status: "in_season", updatedAt: sql`now()` })
      .where(
        and(
          eq(fantasyLeaguesTable.id, ctx.leagueId),
          eq(fantasyLeaguesTable.status, "drafting"),
        ),
      )
      .returning({ id: fantasyLeaguesTable.id });
    // Only the run that ends the draft tells anyone.
    if (started.length > 0) {
      await notifyTeams(
        tx,
        ctx.leagueId,
        ctx.teams.map((team) => ({
          teamId: team.id,
          kind: "draft" as const,
          message: "The draft is done. Set your lineup for the first week.",
          href: `/fantasy/leagues/${ctx.leagueId}/lineup`,
        })),
      );
    }
    await tx.delete(fantasyDraftQueueTable).where(
      inArray(
        fantasyDraftQueueTable.teamId,
        ctx.teams.map((team) => team.id),
      ),
    );
  }
}

/** Load the draft under the league lock, run its clock, and save it. */
async function withDraft<T>(
  leagueId: string,
  now: Date,
  work: (tx: Tx, ctx: DraftContext) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await lock(tx, leagueLockKey(leagueId));
    const ctx = await loadDraft(tx, leagueId);
    if (!ctx) throw new FantasyError("not_found", "This league has no draft.");
    await runClock(tx, ctx, now);
    const result = await work(tx, ctx);
    await runClock(tx, ctx, now);
    await saveDraft(tx, ctx);
    return result;
  });
}

function member(ctx: DraftContext, userId: string) {
  const team = ctx.teams.find((t) => t.userId === userId);
  if (!team) throw new FantasyError("forbidden", "You're not in this league.");
  return team;
}

export async function makeDraftPick(input: {
  leagueId: string;
  userId: string;
  athleteId: string;
  now: Date;
}): Promise<void> {
  await withDraft(input.leagueId, input.now, async (tx, ctx) => {
    const mine = member(ctx, input.userId);
    if (ctx.draft.status !== "live") {
      throw new FantasyError("closed", "The draft isn't live.");
    }
    const up = onClock(ctx)!;
    if (up.team.id !== mine.id) {
      throw new FantasyError("not_your_turn", "It isn't your pick.");
    }
    const athlete = await rosterableAthlete(tx, ctx.leagueId, input.athleteId);
    if (!athlete) {
      throw new FantasyError("unavailable", "That player can't be drafted.");
    }
    await recordPick(tx, ctx, mine, athlete, false);
    ctx.draft.pickDeadline = new Date(
      input.now.getTime() + seconds(ctx.settings.pickSeconds),
    );
  });
}

/** Turn autodraft on or off for your team; on picks at once if you're up. */
export async function setAutodraft(input: {
  leagueId: string;
  userId: string;
  on: boolean;
  now: Date;
}): Promise<void> {
  await withDraft(input.leagueId, input.now, async (tx, ctx) => {
    const mine = member(ctx, input.userId);
    mine.autodraft = input.on;
    await tx
      .update(fantasyTeamsTable)
      .set({ autodraft: input.on, updatedAt: sql`now()` })
      .where(eq(fantasyTeamsTable.id, mine.id));
  });
}

/** The commissioner sets the start time; a time already past starts it now. */
export async function scheduleDraft(input: {
  leagueId: string;
  userId: string;
  startsAt: Date;
  now: Date;
}): Promise<void> {
  await withDraft(input.leagueId, input.now, async (tx, ctx) => {
    if (ctx.commissionerUserId !== input.userId) {
      throw new FantasyError(
        "forbidden",
        "Only the commissioner can schedule the draft.",
      );
    }
    if (ctx.draft.status !== "scheduled") {
      throw new FantasyError("closed", "The draft has already started.");
    }
    ctx.draft.startsAt = new Date(
      Math.max(input.startsAt.getTime(), input.now.getTime()),
    );
    await tx
      .update(fantasyDraftsTable)
      .set({ startsAt: ctx.draft.startsAt, updatedAt: sql`now()` })
      .where(eq(fantasyDraftsTable.id, ctx.draft.id));
  });
}

export type DraftClock = {
  status: string;
  currentPick: number;
  startsAt: Date | null;
  pickDeadline: Date | null;
};

/**
 * The draft's clock, advanced first if a pick is due. Draft rooms poll this,
 * so the common case (nothing due) is one small read and no lock.
 */
export async function pollDraft(input: {
  leagueId: string;
  now: Date;
}): Promise<DraftClock | null> {
  const [row] = await db
    .select({
      status: fantasyDraftsTable.status,
      currentPick: fantasyDraftsTable.currentPick,
      startsAt: fantasyDraftsTable.startsAt,
      pickDeadline: fantasyDraftsTable.pickDeadline,
    })
    .from(fantasyDraftsTable)
    .where(eq(fantasyDraftsTable.leagueId, input.leagueId));
  if (!row) return null;
  if (!isDue(row, input.now)) return row;
  const draft = await withDraft(
    input.leagueId,
    input.now,
    async (_tx, ctx) => ctx.draft,
  );
  return {
    status: draft.status,
    currentPick: draft.currentPick,
    startsAt: draft.startsAt,
    pickDeadline: draft.pickDeadline,
  };
}

function isDue(
  draft: { status: string; startsAt: Date | null; pickDeadline: Date | null },
  now: Date,
) {
  if (draft.status === "scheduled") {
    return draft.startsAt !== null && draft.startsAt <= now;
  }
  return (
    draft.status === "live" &&
    draft.pickDeadline !== null &&
    draft.pickDeadline <= now
  );
}

/** The cron's backstop for drafts nobody is watching. */
export async function advanceDueDrafts(now: Date): Promise<number> {
  const due = await db
    .select({ leagueId: fantasyDraftsTable.leagueId })
    .from(fantasyDraftsTable)
    .where(
      or(
        and(
          eq(fantasyDraftsTable.status, "scheduled"),
          lte(fantasyDraftsTable.startsAt, now),
        ),
        and(
          eq(fantasyDraftsTable.status, "live"),
          lte(fantasyDraftsTable.pickDeadline, now),
        ),
      ),
    );
  for (const { leagueId } of due) {
    await withDraft(leagueId, now, async () => undefined);
  }
  return due.length;
}

export type DraftPick = SchoolLogo & {
  overall: number;
  round: number;
  teamId: string;
  athleteId: string;
  name: string;
  position: FantasyPosition;
  school: string | null;
  isAuto: boolean;
};

export type DraftRoom = {
  leagueId: string;
  leagueName: string;
  status: string;
  startsAt: Date | null;
  currentPick: number;
  pickDeadline: Date | null;
  rounds: number;
  pickSeconds: number;
  isCommissioner: boolean;
  myTeamId: string;
  onClockTeamId: string | null;
  teams: { id: string; name: string; autodraft: boolean }[];
  picks: DraftPick[];
  queue: (SchoolLogo & {
    athleteId: string;
    name: string;
    position: FantasyPosition;
    school: string | null;
  })[];
  available: AvailableAthlete[];
};

/** Everything the draft room shows a member; null for anyone else. */
export async function getDraftRoom(input: {
  leagueId: string;
  userId: string;
  search?: string;
  position?: FantasyPosition;
}): Promise<DraftRoom | null> {
  const ctx = await loadDraft(db, input.leagueId);
  const mine = ctx?.teams.find((team) => team.userId === input.userId);
  if (!ctx || !mine) return null;

  const picks = await db
    .select({
      overall: fantasyDraftPicksTable.overall,
      round: fantasyDraftPicksTable.round,
      teamId: fantasyDraftPicksTable.teamId,
      athleteId: fantasyDraftPicksTable.athleteId,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
      school: schoolsTable.shortName,
      ...schoolLogoColumns,
      isAuto: fantasyDraftPicksTable.isAuto,
    })
    .from(fantasyDraftPicksTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyDraftPicksTable.athleteId),
    )
    .leftJoin(schoolsTable, eq(schoolsTable.id, athletesTable.schoolId))
    .where(eq(fantasyDraftPicksTable.draftId, ctx.draft.id))
    .orderBy(asc(fantasyDraftPicksTable.overall));

  const queue = await db
    .select({
      athleteId: fantasyDraftQueueTable.athleteId,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
      school: schoolsTable.shortName,
      ...schoolLogoColumns,
    })
    .from(fantasyDraftQueueTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyDraftQueueTable.athleteId),
    )
    .leftJoin(schoolsTable, eq(schoolsTable.id, athletesTable.schoolId))
    .where(eq(fantasyDraftQueueTable.teamId, mine.id))
    .orderBy(asc(fantasyDraftQueueTable.rank));
  const picked = new Set(picks.map((pick) => pick.athleteId));

  const available =
    ctx.draft.status === "complete"
      ? []
      : await listAvailableAthletes(db, {
          leagueId: ctx.leagueId,
          pointsSeasonId: await rankingSeasonId(db, ctx.seasonId),
          preset: ctx.settings.scoringPreset,
          search: input.search,
          positions: input.position ? [input.position] : undefined,
          limit: 50,
        });

  const up = ctx.draft.status === "live" ? onClock(ctx) : null;
  return {
    leagueId: ctx.leagueId,
    leagueName: ctx.leagueName,
    status: ctx.draft.status,
    startsAt: ctx.draft.startsAt,
    currentPick: ctx.draft.currentPick,
    pickDeadline: ctx.draft.pickDeadline,
    rounds: ctx.rounds,
    pickSeconds: ctx.settings.pickSeconds,
    isCommissioner: ctx.commissionerUserId === input.userId,
    myTeamId: mine.id,
    onClockTeamId: up?.team.id ?? null,
    teams: ctx.teams.map(({ id, name, autodraft }) => ({
      id,
      name,
      autodraft,
    })),
    picks: picks.map((pick) => ({
      ...pick,
      position: pick.position as FantasyPosition,
    })),
    queue: queue
      .filter((row) => !picked.has(row.athleteId))
      .map((row) => ({ ...row, position: row.position as FantasyPosition })),
    available,
  };
}

async function myTeamInDraft(tx: Tx, leagueId: string, userId: string) {
  const [team] = await tx
    .select({
      id: fantasyTeamsTable.id,
      status: fantasyDraftsTable.status,
    })
    .from(fantasyTeamsTable)
    .innerJoin(
      fantasyDraftsTable,
      eq(fantasyDraftsTable.leagueId, fantasyTeamsTable.leagueId),
    )
    .where(
      and(
        eq(fantasyTeamsTable.leagueId, leagueId),
        eq(fantasyTeamsTable.userId, userId),
      ),
    );
  if (!team) throw new FantasyError("forbidden", "You're not in this league.");
  if (team.status === "complete") {
    throw new FantasyError("closed", "The draft is over.");
  }
  return team.id;
}

/** Add an athlete to the end of your queue. */
export async function queueAthlete(input: {
  leagueId: string;
  userId: string;
  athleteId: string;
}): Promise<void> {
  await db.transaction(async (tx) => {
    const teamId = await myTeamInDraft(tx, input.leagueId, input.userId);
    if (!(await rosterableAthlete(tx, input.leagueId, input.athleteId))) {
      throw new FantasyError("unavailable", "That player can't be drafted.");
    }
    await tx
      .insert(fantasyDraftQueueTable)
      .values({
        teamId,
        athleteId: input.athleteId,
        rank: sql`(select coalesce(max(rank), 0) + 1 from ${fantasyDraftQueueTable} where team_id = ${teamId})`,
      })
      .onConflictDoNothing();
  });
}

export async function unqueueAthlete(input: {
  leagueId: string;
  userId: string;
  athleteId: string;
}): Promise<void> {
  await db.transaction(async (tx) => {
    const teamId = await myTeamInDraft(tx, input.leagueId, input.userId);
    await tx
      .delete(fantasyDraftQueueTable)
      .where(
        and(
          eq(fantasyDraftQueueTable.teamId, teamId),
          eq(fantasyDraftQueueTable.athleteId, input.athleteId),
        ),
      );
  });
}

/** Swap an athlete with the one above (-1) or below (+1) in your queue. */
export async function moveQueuedAthlete(input: {
  leagueId: string;
  userId: string;
  athleteId: string;
  direction: -1 | 1;
}): Promise<void> {
  await db.transaction(async (tx) => {
    const teamId = await myTeamInDraft(tx, input.leagueId, input.userId);
    const rows = await tx
      .select({
        athleteId: fantasyDraftQueueTable.athleteId,
        rank: fantasyDraftQueueTable.rank,
      })
      .from(fantasyDraftQueueTable)
      .where(eq(fantasyDraftQueueTable.teamId, teamId))
      .orderBy(asc(fantasyDraftQueueTable.rank))
      .for("update");
    const index = rows.findIndex((row) => row.athleteId === input.athleteId);
    const other = rows[index + input.direction];
    if (index < 0 || !other) return;
    const self = rows[index]!;
    for (const [athleteId, rank] of [
      [self.athleteId, other.rank],
      [other.athleteId, self.rank],
    ] as const) {
      await tx
        .update(fantasyDraftQueueTable)
        .set({ rank, updatedAt: sql`now()` })
        .where(
          and(
            eq(fantasyDraftQueueTable.teamId, teamId),
            eq(fantasyDraftQueueTable.athleteId, athleteId),
          ),
        );
    }
  });
}
