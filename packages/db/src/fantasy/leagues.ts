import {
  createInviteCode,
  type LeagueSettings,
  leagueSettingsSchema,
  normalizeInviteCode,
  playoffWeeks,
} from "@redshirt-sports/fantasy/league";
import {
  type FantasyPosition,
  type LineupEntry,
  type LineupProblem,
  type LineupSlot,
  validateLineup,
} from "@redshirt-sports/fantasy/roster";
import { roundRobinSchedule } from "@redshirt-sports/fantasy/schedule";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  lt,
  or,
  sql,
} from "drizzle-orm";

import { primaryDb as db } from "../client";
import {
  athletesTable,
  athleteWeekPointsTable,
  fantasyLeaguesTable,
  fantasyLineupSlotsTable,
  fantasyMatchupsTable,
  fantasyRosterEntriesTable,
  fantasyTeamsTable,
  fantasyWeeksTable,
  gamesTable,
  schoolsTable,
  seasonsTable,
} from "../schema";
import { loadFantasyWeeks, syncFantasyWeeks } from "./weeks";

export type FantasyErrorCode =
  | "not_found"
  | "forbidden"
  | "full"
  | "closed"
  | "already_member"
  | "too_few_teams"
  | "no_weeks"
  | "invalid_lineup";

/** A rule a user broke; the message is safe to show them. */
export class FantasyError extends Error {
  constructor(
    readonly code: FantasyErrorCode,
    message: string,
    readonly problems: LineupProblem[] = [],
  ) {
    super(message);
    this.name = "FantasyError";
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Serializes joins, locks and lineup saves on one key; released at commit. */
async function lock(tx: Tx, key: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
  );
}

function parseSettings(value: unknown): LeagueSettings {
  return leagueSettingsSchema.parse(value);
}

const MIN_TEAMS = 4;

/** The football season fantasy leagues are created in: the latest one loaded. */
export async function getFantasySeason(sportId: string) {
  const [season] = await db
    .select({ id: seasonsTable.id, year: seasonsTable.year })
    .from(seasonsTable)
    .where(eq(seasonsTable.sportId, sportId))
    .orderBy(desc(seasonsTable.year))
    .limit(1);
  return season ?? null;
}

export async function createLeague(input: {
  userId: string;
  seasonId: string;
  name: string;
  teamName: string;
  settings: LeagueSettings;
}): Promise<{ leagueId: string; inviteCode: string }> {
  const settings = parseSettings(input.settings);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = createInviteCode();
    const created = await db.transaction(async (tx) => {
      const [league] = await tx
        .insert(fantasyLeaguesTable)
        .values({
          seasonId: input.seasonId,
          name: input.name,
          commissionerUserId: input.userId,
          inviteCode,
          settings,
        })
        .onConflictDoNothing({ target: fantasyLeaguesTable.inviteCode })
        .returning({ id: fantasyLeaguesTable.id });
      if (!league) return null;
      await tx.insert(fantasyTeamsTable).values({
        leagueId: league.id,
        userId: input.userId,
        name: input.teamName,
      });
      return league.id;
    });
    if (created) return { leagueId: created, inviteCode };
  }
  throw new Error("Couldn't find a free invite code.");
}

export async function joinLeague(input: {
  userId: string;
  inviteCode: string;
  teamName: string;
}): Promise<{ leagueId: string }> {
  const code = normalizeInviteCode(input.inviteCode);
  return db.transaction(async (tx) => {
    const [league] = await tx
      .select({
        id: fantasyLeaguesTable.id,
        status: fantasyLeaguesTable.status,
        settings: fantasyLeaguesTable.settings,
      })
      .from(fantasyLeaguesTable)
      .where(eq(fantasyLeaguesTable.inviteCode, code));
    if (!league) {
      throw new FantasyError("not_found", "No league has that invite code.");
    }
    await lock(tx, `fantasy-league:${league.id}`);
    // Re-read the status under the lock: the commissioner may have just locked it.
    const [current] = await tx
      .select({ status: fantasyLeaguesTable.status })
      .from(fantasyLeaguesTable)
      .where(eq(fantasyLeaguesTable.id, league.id));
    if (current?.status !== "setup") {
      throw new FantasyError(
        "closed",
        "This league has already drafted or started.",
      );
    }
    const [teams] = await tx
      .select({ total: count() })
      .from(fantasyTeamsTable)
      .where(eq(fantasyTeamsTable.leagueId, league.id));
    if ((teams?.total ?? 0) >= parseSettings(league.settings).teamCount) {
      throw new FantasyError("full", "This league is full.");
    }
    const [team] = await tx
      .insert(fantasyTeamsTable)
      .values({
        leagueId: league.id,
        userId: input.userId,
        name: input.teamName,
      })
      .onConflictDoNothing({
        target: [fantasyTeamsTable.leagueId, fantasyTeamsTable.userId],
      })
      .returning({ id: fantasyTeamsTable.id });
    if (!team) {
      throw new FantasyError(
        "already_member",
        "You're already in this league.",
      );
    }
    return { leagueId: league.id };
  });
}

export type MyLeague = {
  id: string;
  name: string;
  status: string;
  teamId: string;
  teamName: string;
  teams: number;
  isCommissioner: boolean;
};

export async function listLeaguesForUser(userId: string): Promise<MyLeague[]> {
  const rows = await db
    .select({
      id: fantasyLeaguesTable.id,
      name: fantasyLeaguesTable.name,
      status: fantasyLeaguesTable.status,
      commissionerUserId: fantasyLeaguesTable.commissionerUserId,
      teamId: fantasyTeamsTable.id,
      teamName: fantasyTeamsTable.name,
      teams: sql<number>`(select count(*)::int from ${fantasyTeamsTable} t where t.league_id = ${fantasyLeaguesTable.id})`,
    })
    .from(fantasyTeamsTable)
    .innerJoin(
      fantasyLeaguesTable,
      eq(fantasyLeaguesTable.id, fantasyTeamsTable.leagueId),
    )
    .where(eq(fantasyTeamsTable.userId, userId))
    .orderBy(desc(fantasyLeaguesTable.createdAt));
  return rows.map(({ commissionerUserId, ...row }) => ({
    ...row,
    isCommissioner: commissionerUserId === userId,
  }));
}

export type LeagueView = {
  id: string;
  seasonId: string;
  name: string;
  status: string;
  inviteCode: string;
  settings: LeagueSettings;
  firstWeek: number | null;
  lastRegularWeek: number | null;
  isCommissioner: boolean;
  myTeamId: string;
  teams: { id: string; name: string; draftPosition: number | null }[];
};

/** A league as one of its members sees it; null for anyone else. */
export async function getLeagueForMember(input: {
  leagueId: string;
  userId: string;
}): Promise<LeagueView | null> {
  const [league] = await db
    .select({
      id: fantasyLeaguesTable.id,
      seasonId: fantasyLeaguesTable.seasonId,
      name: fantasyLeaguesTable.name,
      status: fantasyLeaguesTable.status,
      inviteCode: fantasyLeaguesTable.inviteCode,
      settings: fantasyLeaguesTable.settings,
      firstWeek: fantasyLeaguesTable.firstWeek,
      lastRegularWeek: fantasyLeaguesTable.lastRegularWeek,
      commissionerUserId: fantasyLeaguesTable.commissionerUserId,
    })
    .from(fantasyLeaguesTable)
    .where(eq(fantasyLeaguesTable.id, input.leagueId));
  if (!league) return null;
  const teams = await db
    .select({
      id: fantasyTeamsTable.id,
      name: fantasyTeamsTable.name,
      userId: fantasyTeamsTable.userId,
      draftPosition: fantasyTeamsTable.draftPosition,
    })
    .from(fantasyTeamsTable)
    .where(eq(fantasyTeamsTable.leagueId, league.id))
    .orderBy(
      sql`${fantasyTeamsTable.draftPosition} nulls last`,
      asc(fantasyTeamsTable.createdAt),
    );
  const mine = teams.find((team) => team.userId === input.userId);
  if (!mine) return null;
  const { commissionerUserId, settings, ...rest } = league;
  return {
    ...rest,
    settings: parseSettings(settings),
    isCommissioner: commissionerUserId === input.userId,
    myTeamId: mine.id,
    teams: teams.map(({ userId: _userId, ...team }) => team),
  };
}

/** Fisher–Yates with crypto randomness: draft order shouldn't be guessable. */
function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * The commissioner closes sign-ups: draft order is drawn, waiver priority is
 * its reverse, and the regular season is scheduled from the next fantasy week
 * to start through the weeks left before the playoffs.
 */
export async function lockLeague(input: {
  leagueId: string;
  userId: string;
  now: Date;
}): Promise<{ firstWeek: number; lastRegularWeek: number }> {
  return db.transaction(async (tx) => {
    await lock(tx, `fantasy-league:${input.leagueId}`);
    const [league] = await tx
      .select({
        seasonId: fantasyLeaguesTable.seasonId,
        status: fantasyLeaguesTable.status,
        settings: fantasyLeaguesTable.settings,
        commissionerUserId: fantasyLeaguesTable.commissionerUserId,
      })
      .from(fantasyLeaguesTable)
      .where(eq(fantasyLeaguesTable.id, input.leagueId));
    if (!league) throw new FantasyError("not_found", "No such league.");
    if (league.commissionerUserId !== input.userId) {
      throw new FantasyError(
        "forbidden",
        "Only the commissioner can lock the league.",
      );
    }
    if (league.status !== "setup") {
      throw new FantasyError("closed", "This league is already locked.");
    }
    const settings = parseSettings(league.settings);
    const teams = await tx
      .select({ id: fantasyTeamsTable.id })
      .from(fantasyTeamsTable)
      .where(eq(fantasyTeamsTable.leagueId, input.leagueId));
    if (teams.length < MIN_TEAMS) {
      throw new FantasyError(
        "too_few_teams",
        `A league needs at least ${MIN_TEAMS} teams.`,
      );
    }

    let weeks = await loadFantasyWeeks(league.seasonId);
    if (weeks.length === 0) weeks = await syncFantasyWeeks(league.seasonId);
    const upcoming = weeks.filter(
      (week) => week.startsAt.getTime() > input.now.getTime(),
    );
    const regularCount = upcoming.length - playoffWeeks(settings.playoffTeams);
    if (regularCount < 1) {
      throw new FantasyError(
        "no_weeks",
        "There aren't enough weeks left this season to play.",
      );
    }
    const regular = upcoming.slice(0, regularCount);

    const order = shuffle(teams.map((team) => team.id));
    for (const [index, teamId] of order.entries()) {
      await tx
        .update(fantasyTeamsTable)
        .set({
          draftPosition: index + 1,
          waiverPriority: order.length - index,
          updatedAt: sql`now()`,
        })
        .where(eq(fantasyTeamsTable.id, teamId));
    }

    const schedule = roundRobinSchedule(order.length, regular.length);
    await tx.insert(fantasyMatchupsTable).values(
      schedule.map((matchup) => ({
        leagueId: input.leagueId,
        fantasyWeekId: regular[matchup.week - 1]!.id,
        homeTeamId: order[matchup.home]!,
        awayTeamId: matchup.away === null ? null : order[matchup.away]!,
      })),
    );

    const firstWeek = regular[0]!.number;
    const lastRegularWeek = regular.at(-1)!.number;
    await tx
      .update(fantasyLeaguesTable)
      .set({
        status: "drafting",
        firstWeek,
        lastRegularWeek,
        updatedAt: sql`now()`,
      })
      .where(eq(fantasyLeaguesTable.id, input.leagueId));
    return { firstWeek, lastRegularWeek };
  });
}

export type ScheduleRow = {
  week: number;
  homeTeamId: string;
  awayTeamId: string | null;
  homePoints: number | null;
  awayPoints: number | null;
  isFinal: boolean;
};

export async function getLeagueSchedule(
  leagueId: string,
): Promise<ScheduleRow[]> {
  return db
    .select({
      week: fantasyWeeksTable.number,
      homeTeamId: fantasyMatchupsTable.homeTeamId,
      awayTeamId: fantasyMatchupsTable.awayTeamId,
      homePoints: fantasyMatchupsTable.homePoints,
      awayPoints: fantasyMatchupsTable.awayPoints,
      isFinal: fantasyMatchupsTable.isFinal,
    })
    .from(fantasyMatchupsTable)
    .innerJoin(
      fantasyWeeksTable,
      eq(fantasyWeeksTable.id, fantasyMatchupsTable.fantasyWeekId),
    )
    .where(eq(fantasyMatchupsTable.leagueId, leagueId))
    .orderBy(asc(fantasyWeeksTable.number));
}

export type LineupPlayer = {
  athleteId: string;
  name: string;
  position: FantasyPosition;
  slot: LineupSlot;
  school: string | null;
  /** The athlete's game that week, if the team plays. */
  game: { opponent: string; home: boolean; kickoffAt: Date | null } | null;
  locked: boolean;
  points: number | null;
};

type WeekBounds = { id: string; startsAt: Date; endsAt: Date };

/** The team's roster as it stands for a week: saved lineup, else roster slots. */
async function effectiveLineup(
  tx: Tx | typeof db,
  teamId: string,
  week: WeekBounds,
  now: Date,
  preset: string,
): Promise<LineupPlayer[]> {
  const roster = await tx
    .select({
      athleteId: athletesTable.id,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
      teamExternalId: athletesTable.teamExternalId,
      school: schoolsTable.shortName,
      rosterSlot: fantasyRosterEntriesTable.slot,
      savedSlot: fantasyLineupSlotsTable.slot,
      points: athleteWeekPointsTable.points,
    })
    .from(fantasyRosterEntriesTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyRosterEntriesTable.athleteId),
    )
    .leftJoin(schoolsTable, eq(schoolsTable.id, athletesTable.schoolId))
    .leftJoin(
      fantasyLineupSlotsTable,
      and(
        eq(fantasyLineupSlotsTable.teamId, teamId),
        eq(fantasyLineupSlotsTable.fantasyWeekId, week.id),
        eq(fantasyLineupSlotsTable.athleteId, athletesTable.id),
      ),
    )
    .leftJoin(
      athleteWeekPointsTable,
      and(
        eq(athleteWeekPointsTable.athleteId, athletesTable.id),
        eq(athleteWeekPointsTable.fantasyWeekId, week.id),
        eq(athleteWeekPointsTable.preset, preset),
      ),
    )
    .where(eq(fantasyRosterEntriesTable.teamId, teamId));

  const teamIds = [
    ...new Set(roster.flatMap((row) => row.teamExternalId ?? [])),
  ];
  const games =
    teamIds.length === 0
      ? []
      : await tx
          .select({
            homeExternalId: gamesTable.homeExternalId,
            awayExternalId: gamesTable.awayExternalId,
            homeName: gamesTable.homeShortName,
            awayName: gamesTable.awayShortName,
            kickoffAt: gamesTable.kickoffAt,
            status: gamesTable.status,
          })
          .from(gamesTable)
          .where(
            and(
              eq(gamesTable.source, "espn"),
              gte(gamesTable.kickoffAt, week.startsAt),
              lt(gamesTable.kickoffAt, week.endsAt),
              or(
                inArray(gamesTable.homeExternalId, teamIds),
                inArray(gamesTable.awayExternalId, teamIds),
              ),
            ),
          );

  return roster.map((row) => {
    const game = games.find(
      (g) =>
        g.homeExternalId === row.teamExternalId ||
        g.awayExternalId === row.teamExternalId,
    );
    const home = game?.homeExternalId === row.teamExternalId;
    const started =
      game != null &&
      (game.status === "in_progress" ||
        game.status === "final" ||
        (game.kickoffAt != null && game.kickoffAt.getTime() <= now.getTime()));
    return {
      athleteId: row.athleteId,
      name: row.name,
      position: (row.position ?? "RB") as FantasyPosition,
      slot: (row.savedSlot ?? row.rosterSlot) as LineupSlot,
      school: row.school,
      game: game
        ? {
            opponent: (home ? game.awayName : game.homeName) ?? "TBA",
            home,
            kickoffAt: game.kickoffAt,
          }
        : null,
      // A whole week is locked once it ends, game or no game.
      locked: started || week.endsAt.getTime() <= now.getTime(),
      points: row.points,
    };
  });
}

async function loadWeek(fantasyWeekId: string): Promise<WeekBounds> {
  const [week] = await db
    .select({
      id: fantasyWeeksTable.id,
      startsAt: fantasyWeeksTable.startsAt,
      endsAt: fantasyWeeksTable.endsAt,
    })
    .from(fantasyWeeksTable)
    .where(eq(fantasyWeeksTable.id, fantasyWeekId));
  if (!week) throw new FantasyError("not_found", "No such week.");
  return week;
}

/** The team's owner (and only they) sees and sets its lineup. */
async function ownedTeam(tx: Tx | typeof db, teamId: string, userId: string) {
  const [team] = await tx
    .select({
      id: fantasyTeamsTable.id,
      userId: fantasyTeamsTable.userId,
      settings: fantasyLeaguesTable.settings,
    })
    .from(fantasyTeamsTable)
    .innerJoin(
      fantasyLeaguesTable,
      eq(fantasyLeaguesTable.id, fantasyTeamsTable.leagueId),
    )
    .where(eq(fantasyTeamsTable.id, teamId));
  if (!team) throw new FantasyError("not_found", "No such team.");
  if (team.userId !== userId) {
    throw new FantasyError("forbidden", "That isn't your team.");
  }
  return { ...team, settings: parseSettings(team.settings) };
}

export async function getLineup(input: {
  teamId: string;
  userId: string;
  fantasyWeekId: string;
  now: Date;
}): Promise<LineupPlayer[]> {
  const team = await ownedTeam(db, input.teamId, input.userId);
  const week = await loadWeek(input.fantasyWeekId);
  return effectiveLineup(
    db,
    input.teamId,
    week,
    input.now,
    team.settings.scoringPreset,
  );
}

/**
 * Save a team's lineup for a week. Every rostered athlete must be placed;
 * athletes whose games have started keep their slot. The roster's default
 * slots follow, so later weeks without a saved lineup inherit it.
 */
export async function saveLineup(input: {
  teamId: string;
  userId: string;
  fantasyWeekId: string;
  entries: { athleteId: string; slot: LineupSlot }[];
  now: Date;
}): Promise<void> {
  const week = await loadWeek(input.fantasyWeekId);
  await db.transaction(async (tx) => {
    await lock(tx, `fantasy-lineup:${input.teamId}:${week.id}`);
    const team = await ownedTeam(tx, input.teamId, input.userId);
    const current = await effectiveLineup(
      tx,
      input.teamId,
      week,
      input.now,
      team.settings.scoringPreset,
    );
    const byId = new Map(current.map((player) => [player.athleteId, player]));
    const placed = new Set(input.entries.map((entry) => entry.athleteId));
    if (
      input.entries.some((entry) => !byId.has(entry.athleteId)) ||
      current.some((player) => !placed.has(player.athleteId))
    ) {
      throw new FantasyError(
        "invalid_lineup",
        "Place every player on your roster, and only them.",
      );
    }
    const proposed: LineupEntry[] = input.entries.map((entry) => {
      const player = byId.get(entry.athleteId)!;
      return {
        athleteId: entry.athleteId,
        position: player.position,
        slot: entry.slot,
        locked: player.locked,
      };
    });
    const previous: LineupEntry[] = current.map((player) => ({
      athleteId: player.athleteId,
      position: player.position,
      slot: player.slot,
      locked: player.locked,
    }));
    const problems = validateLineup(
      proposed,
      team.settings.rosterSlots,
      previous,
    );
    if (problems.length > 0) {
      throw new FantasyError(
        "invalid_lineup",
        problems[0]?.kind === "locked"
          ? "A player whose game has started can't be moved."
          : "That lineup doesn't fit your league's roster slots.",
        problems,
      );
    }

    await tx
      .delete(fantasyLineupSlotsTable)
      .where(
        and(
          eq(fantasyLineupSlotsTable.teamId, input.teamId),
          eq(fantasyLineupSlotsTable.fantasyWeekId, week.id),
        ),
      );
    await tx.insert(fantasyLineupSlotsTable).values(
      input.entries.map((entry) => ({
        teamId: input.teamId,
        fantasyWeekId: week.id,
        athleteId: entry.athleteId,
        slot: entry.slot,
      })),
    );
    for (const entry of input.entries) {
      await tx
        .update(fantasyRosterEntriesTable)
        .set({ slot: entry.slot, updatedAt: sql`now()` })
        .where(
          and(
            eq(fantasyRosterEntriesTable.teamId, input.teamId),
            eq(fantasyRosterEntriesTable.athleteId, entry.athleteId),
            sql`${fantasyRosterEntriesTable.slot} <> ${entry.slot}`,
          ),
        );
    }
  });
}
