import type { LeagueSettings } from "@redshirt-sports/fantasy/league";
import {
  firstPlayoffRound,
  nextPlayoffRound,
  type PlayoffGame,
} from "@redshirt-sports/fantasy/playoffs";
import {
  type FantasyPosition,
  type LineupSlot,
  openSlotFor,
} from "@redshirt-sports/fantasy/roster";
import { computeStandings } from "@redshirt-sports/fantasy/schedule";
import { resolveWaivers } from "@redshirt-sports/fantasy/waivers";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  lt,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { primaryDb as db } from "../client";
import {
  athletesTable,
  athleteWeekPointsTable,
  fantasyLeaguesTable,
  fantasyLineupSlotsTable,
  fantasyMatchupsTable,
  fantasyRosterEntriesTable,
  fantasyTeamsTable,
  fantasyTradeItemsTable,
  fantasyTradeOffersTable,
  fantasyTransactionsTable,
  fantasyWaiverClaimsTable,
  fantasyWaiverHoldsTable,
  fantasyWeeksTable,
  gamesTable,
  schoolsTable,
} from "../schema";
import {
  type AvailableAthlete,
  listAvailableAthletes,
  rosterableAthlete,
} from "./athletes";
import { type NewNotification, notifyTeams } from "./notifications";
import {
  type Db,
  FantasyError,
  leagueLockKey,
  lock,
  parseSettings,
  type SchoolLogo,
  schoolLogoColumns,
  type Tx,
} from "./shared";
import { type FantasyWeekRow, loadFantasyWeeks, weekFor } from "./weeks";

/**
 * A week is scored this long after it ends, once Sunday's and Tuesday's stat
 * corrections are in. Dropped players clear waivers at the same moment.
 */
export const FINALIZE_DELAY_HOURS = 30;
const finalizeDelayMs = FINALIZE_DELAY_HOURS * 60 * 60 * 1000;

/** When the next waiver run is: the next week's scoring, else two days out. */
export function nextWaiverRun(
  weeks: readonly FantasyWeekRow[],
  now: Date,
): Date {
  const next = weeks
    .map((week) => new Date(week.endsAt.getTime() + finalizeDelayMs))
    .find((runAt) => runAt > now);
  return next ?? new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
}

type SeasonLeague = {
  leagueId: string;
  seasonId: string;
  settings: LeagueSettings;
  teamId: string;
  weeks: FantasyWeekRow[];
  week: FantasyWeekRow | null;
};

/** Lock an in-season league and find the caller's team in it. */
async function lockSeasonLeague(
  tx: Tx,
  leagueId: string,
  userId: string,
  now: Date,
): Promise<SeasonLeague> {
  await lock(tx, leagueLockKey(leagueId));
  const [row] = await tx
    .select({
      seasonId: fantasyLeaguesTable.seasonId,
      status: fantasyLeaguesTable.status,
      settings: fantasyLeaguesTable.settings,
      teamId: fantasyTeamsTable.id,
    })
    .from(fantasyLeaguesTable)
    .innerJoin(
      fantasyTeamsTable,
      and(
        eq(fantasyTeamsTable.leagueId, fantasyLeaguesTable.id),
        eq(fantasyTeamsTable.userId, userId),
      ),
    )
    .where(eq(fantasyLeaguesTable.id, leagueId));
  if (!row) throw new FantasyError("forbidden", "You're not in this league.");
  if (row.status !== "in_season") {
    throw new FantasyError(
      "closed",
      row.status === "complete"
        ? "This league's season is over."
        : "Roster moves open after the draft.",
    );
  }
  const weeks = await loadFantasyWeeks(row.seasonId);
  return {
    leagueId,
    seasonId: row.seasonId,
    settings: parseSettings(row.settings),
    teamId: row.teamId,
    weeks,
    week: weekFor(weeks, now),
  };
}

/** Athletes whose game in the current week has started can't be moved. */
async function lockedAthletes(
  tx: Tx,
  athleteIds: readonly string[],
  week: FantasyWeekRow | null,
  now: Date,
): Promise<Set<string>> {
  if (!week || athleteIds.length === 0) return new Set();
  const rows = await tx
    .select({ athleteId: athletesTable.id })
    .from(athletesTable)
    .where(
      and(
        inArray(athletesTable.id, [...athleteIds]),
        exists(
          tx
            .select({ one: sql`1` })
            .from(gamesTable)
            .where(
              and(
                eq(gamesTable.source, "espn"),
                gte(gamesTable.kickoffAt, week.startsAt),
                lt(gamesTable.kickoffAt, week.endsAt),
                or(
                  eq(gamesTable.homeExternalId, athletesTable.teamExternalId),
                  eq(gamesTable.awayExternalId, athletesTable.teamExternalId),
                ),
                or(
                  inArray(gamesTable.status, ["in_progress", "final"]),
                  lte(gamesTable.kickoffAt, now),
                ),
              ),
            ),
        ),
      ),
    );
  return new Set(rows.map((row) => row.athleteId));
}

async function assertUnlocked(
  tx: Tx,
  athletes: readonly { id: string; name: string }[],
  week: FantasyWeekRow | null,
  now: Date,
) {
  const locked = await lockedAthletes(
    tx,
    athletes.map((athlete) => athlete.id),
    week,
    now,
  );
  const first = athletes.find((athlete) => locked.has(athlete.id));
  if (first) {
    throw new FantasyError(
      "locked",
      `${first.name}'s game has started; try again next week.`,
    );
  }
}

type RosterRow = {
  athleteId: string;
  name: string;
  position: FantasyPosition;
  slot: LineupSlot;
};

async function rosterOf(tx: Tx, teamId: string): Promise<RosterRow[]> {
  const rows = await tx
    .select({
      athleteId: fantasyRosterEntriesTable.athleteId,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
      slot: fantasyRosterEntriesTable.slot,
    })
    .from(fantasyRosterEntriesTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyRosterEntriesTable.athleteId),
    )
    .where(eq(fantasyRosterEntriesTable.teamId, teamId))
    .orderBy(asc(fantasyRosterEntriesTable.createdAt));
  return rows.map((row) => ({
    ...row,
    position: row.position as FantasyPosition,
    slot: row.slot as LineupSlot,
  }));
}

/**
 * Take athletes off a team: the roster entry, their spot in this week's
 * lineup, and every saved lineup for weeks that haven't started.
 */
async function removeFromTeam(
  tx: Tx,
  teamId: string,
  athleteIds: readonly string[],
  now: Date,
) {
  if (athleteIds.length === 0) return;
  await tx
    .delete(fantasyRosterEntriesTable)
    .where(
      and(
        eq(fantasyRosterEntriesTable.teamId, teamId),
        inArray(fantasyRosterEntriesTable.athleteId, [...athleteIds]),
      ),
    );
  await tx
    .delete(fantasyLineupSlotsTable)
    .where(
      and(
        eq(fantasyLineupSlotsTable.teamId, teamId),
        inArray(fantasyLineupSlotsTable.athleteId, [...athleteIds]),
        inArray(
          fantasyLineupSlotsTable.fantasyWeekId,
          tx
            .select({ id: fantasyWeeksTable.id })
            .from(fantasyWeeksTable)
            .where(gt(fantasyWeeksTable.endsAt, now)),
        ),
      ),
    );
}

/**
 * Put an athlete on a team in the first slot that fits without moving anyone.
 * This week's saved lineup gets them too, so they count once they're started.
 */
async function addToTeam(
  tx: Tx,
  league: {
    leagueId: string;
    settings: LeagueSettings;
    week: FantasyWeekRow | null;
  },
  teamId: string,
  athlete: { id: string; name: string; position: FantasyPosition },
) {
  const roster = await rosterOf(tx, teamId);
  const slot = openSlotFor(
    league.settings.rosterSlots,
    roster.map((row) => row.slot),
    athlete.position,
  );
  if (!slot) {
    throw new FantasyError(
      "no_room",
      `There's no room on the roster for ${athlete.name}; drop someone first.`,
    );
  }
  await tx.insert(fantasyRosterEntriesTable).values({
    leagueId: league.leagueId,
    teamId,
    athleteId: athlete.id,
    slot,
  });
  if (!league.week) return;
  const saved = await tx
    .select({ slot: fantasyLineupSlotsTable.slot })
    .from(fantasyLineupSlotsTable)
    .where(
      and(
        eq(fantasyLineupSlotsTable.teamId, teamId),
        eq(fantasyLineupSlotsTable.fantasyWeekId, league.week.id),
      ),
    );
  if (saved.length === 0) return;
  await tx
    .insert(fantasyLineupSlotsTable)
    .values({
      teamId,
      fantasyWeekId: league.week.id,
      athleteId: athlete.id,
      slot:
        openSlotFor(
          league.settings.rosterSlots,
          saved.map((row) => row.slot as LineupSlot),
          athlete.position,
        ) ?? "BENCH",
    })
    .onConflictDoNothing();
}

async function teamNames(
  tx: Tx | Db,
  teamIds: readonly string[],
): Promise<Map<string, string>> {
  if (teamIds.length === 0) return new Map();
  const rows = await tx
    .select({ id: fantasyTeamsTable.id, name: fantasyTeamsTable.name })
    .from(fantasyTeamsTable)
    .where(inArray(fantasyTeamsTable.id, [...teamIds]));
  return new Map(rows.map((row) => [row.id, row.name]));
}

const activityHref = (leagueId: string) =>
  `/fantasy/leagues/${leagueId}/activity`;

async function holdOnWaivers(
  tx: Tx,
  league: SeasonLeague,
  athleteIds: readonly string[],
  now: Date,
) {
  if (athleteIds.length === 0) return;
  const clearsAt = nextWaiverRun(league.weeks, now);
  await tx
    .insert(fantasyWaiverHoldsTable)
    .values(
      athleteIds.map((athleteId) => ({
        leagueId: league.leagueId,
        athleteId,
        clearsAt,
      })),
    )
    .onConflictDoUpdate({
      target: [
        fantasyWaiverHoldsTable.leagueId,
        fantasyWaiverHoldsTable.athleteId,
      ],
      set: { clearsAt },
    });
}

export async function listFreeAgents(input: {
  leagueId: string;
  userId: string;
  search?: string;
  position?: FantasyPosition;
  limit?: number;
}): Promise<AvailableAthlete[]> {
  const [league] = await db
    .select({
      seasonId: fantasyLeaguesTable.seasonId,
      settings: fantasyLeaguesTable.settings,
    })
    .from(fantasyLeaguesTable)
    .innerJoin(
      fantasyTeamsTable,
      and(
        eq(fantasyTeamsTable.leagueId, fantasyLeaguesTable.id),
        eq(fantasyTeamsTable.userId, input.userId),
      ),
    )
    .where(eq(fantasyLeaguesTable.id, input.leagueId));
  if (!league) return [];
  return listAvailableAthletes(db, {
    leagueId: input.leagueId,
    pointsSeasonId: league.seasonId,
    preset: parseSettings(league.settings).scoringPreset,
    search: input.search,
    positions: input.position ? [input.position] : undefined,
    limit: input.limit ?? 50,
  });
}

/**
 * Add a free agent, drop a player, or both at once. A dropped player goes on
 * waivers until the next run; a player on waivers needs a claim instead.
 */
export async function addDropAthlete(input: {
  leagueId: string;
  userId: string;
  addAthleteId?: string;
  dropAthleteId?: string;
  now: Date;
}): Promise<void> {
  if (!input.addAthleteId && !input.dropAthleteId) {
    throw new FantasyError("unavailable", "Pick a player to add or drop.");
  }
  await db.transaction(async (tx) => {
    const league = await lockSeasonLeague(
      tx,
      input.leagueId,
      input.userId,
      input.now,
    );
    const roster = await rosterOf(tx, league.teamId);
    const drop = input.dropAthleteId
      ? roster.find((row) => row.athleteId === input.dropAthleteId)
      : undefined;
    if (input.dropAthleteId && !drop) {
      throw new FantasyError("unavailable", "That player isn't on your team.");
    }
    const add = input.addAthleteId
      ? await rosterableAthlete(tx, input.leagueId, input.addAthleteId)
      : null;
    if (input.addAthleteId) {
      if (!add) {
        throw new FantasyError("unavailable", "That player can't be added.");
      }
      const [taken] = await tx
        .select({ teamId: fantasyRosterEntriesTable.teamId })
        .from(fantasyRosterEntriesTable)
        .where(
          and(
            eq(fantasyRosterEntriesTable.leagueId, input.leagueId),
            eq(fantasyRosterEntriesTable.athleteId, add.id),
          ),
        );
      if (taken) {
        throw new FantasyError("unavailable", `${add.name} is on a team.`);
      }
      const [hold] = await tx
        .select({ clearsAt: fantasyWaiverHoldsTable.clearsAt })
        .from(fantasyWaiverHoldsTable)
        .where(
          and(
            eq(fantasyWaiverHoldsTable.leagueId, input.leagueId),
            eq(fantasyWaiverHoldsTable.athleteId, add.id),
            gt(fantasyWaiverHoldsTable.clearsAt, input.now),
          ),
        );
      if (hold) {
        throw new FantasyError(
          "on_waivers",
          `${add.name} is on waivers; put in a claim instead.`,
        );
      }
    }
    await assertUnlocked(
      tx,
      [
        ...(drop ? [{ id: drop.athleteId, name: drop.name }] : []),
        ...(add ? [add] : []),
      ],
      league.week,
      input.now,
    );

    if (drop) {
      await removeFromTeam(tx, league.teamId, [drop.athleteId], input.now);
      await holdOnWaivers(tx, league, [drop.athleteId], input.now);
    }
    if (add) await addToTeam(tx, league, league.teamId, add);
    await tx.insert(fantasyTransactionsTable).values({
      leagueId: input.leagueId,
      teamId: league.teamId,
      kind: add ? "add" : "drop",
      addedAthleteId: add?.id ?? null,
      droppedAthleteId: drop?.athleteId ?? null,
    });
  });
}

export async function claimOffWaivers(input: {
  leagueId: string;
  userId: string;
  addAthleteId: string;
  dropAthleteId?: string;
  now: Date;
}): Promise<void> {
  await db.transaction(async (tx) => {
    const league = await lockSeasonLeague(
      tx,
      input.leagueId,
      input.userId,
      input.now,
    );
    const [hold] = await tx
      .select({ name: athletesTable.name })
      .from(fantasyWaiverHoldsTable)
      .innerJoin(
        athletesTable,
        eq(athletesTable.id, fantasyWaiverHoldsTable.athleteId),
      )
      .where(
        and(
          eq(fantasyWaiverHoldsTable.leagueId, input.leagueId),
          eq(fantasyWaiverHoldsTable.athleteId, input.addAthleteId),
          gt(fantasyWaiverHoldsTable.clearsAt, input.now),
        ),
      );
    if (!hold) {
      throw new FantasyError(
        "unavailable",
        "That player isn't on waivers; add him as a free agent.",
      );
    }
    if (input.dropAthleteId) {
      const roster = await rosterOf(tx, league.teamId);
      if (!roster.some((row) => row.athleteId === input.dropAthleteId)) {
        throw new FantasyError(
          "unavailable",
          "That player isn't on your team.",
        );
      }
    }
    const [claim] = await tx
      .insert(fantasyWaiverClaimsTable)
      .values({
        leagueId: input.leagueId,
        teamId: league.teamId,
        addAthleteId: input.addAthleteId,
        dropAthleteId: input.dropAthleteId ?? null,
        rank: sql`(select coalesce(max(rank), 0) + 1 from ${fantasyWaiverClaimsTable} where team_id = ${league.teamId} and status = 'pending')`,
      })
      .returning({ id: fantasyWaiverClaimsTable.id });
    return claim;
  });
}

export async function cancelWaiverClaim(input: {
  claimId: string;
  userId: string;
}): Promise<void> {
  const cancelled = await db
    .update(fantasyWaiverClaimsTable)
    .set({ status: "cancelled", updatedAt: sql`now()` })
    .where(
      and(
        eq(fantasyWaiverClaimsTable.id, input.claimId),
        eq(fantasyWaiverClaimsTable.status, "pending"),
        inArray(
          fantasyWaiverClaimsTable.teamId,
          db
            .select({ id: fantasyTeamsTable.id })
            .from(fantasyTeamsTable)
            .where(eq(fantasyTeamsTable.userId, input.userId)),
        ),
      ),
    )
    .returning({ id: fantasyWaiverClaimsTable.id });
  if (cancelled.length === 0) {
    throw new FantasyError(
      "not_found",
      "No pending claim of yours by that id.",
    );
  }
}

/**
 * Settle claims on every athlete whose waiver hold has cleared, league by
 * league, in rolling priority order. Cleared holds are then removed.
 */
export async function processWaivers(now: Date): Promise<number> {
  const leagues = await db
    .selectDistinct({ leagueId: fantasyWaiverHoldsTable.leagueId })
    .from(fantasyWaiverHoldsTable)
    .where(lte(fantasyWaiverHoldsTable.clearsAt, now));
  for (const { leagueId } of leagues) {
    await db.transaction(async (tx) => {
      await lock(tx, leagueLockKey(leagueId));
      await runWaivers(tx, leagueId, now);
    });
  }
  return leagues.length;
}

async function runWaivers(tx: Tx, leagueId: string, now: Date) {
  const [league] = await tx
    .select({
      seasonId: fantasyLeaguesTable.seasonId,
      settings: fantasyLeaguesTable.settings,
    })
    .from(fantasyLeaguesTable)
    .where(eq(fantasyLeaguesTable.id, leagueId));
  const settings = parseSettings(league!.settings);
  const weeks = await loadFantasyWeeks(league!.seasonId);
  const context = { leagueId, settings, week: weekFor(weeks, now) };

  const claims = await tx
    .select({
      id: fantasyWaiverClaimsTable.id,
      teamId: fantasyWaiverClaimsTable.teamId,
      addAthleteId: fantasyWaiverClaimsTable.addAthleteId,
      dropAthleteId: fantasyWaiverClaimsTable.dropAthleteId,
    })
    .from(fantasyWaiverClaimsTable)
    .innerJoin(
      fantasyWaiverHoldsTable,
      and(
        eq(fantasyWaiverHoldsTable.leagueId, fantasyWaiverClaimsTable.leagueId),
        eq(
          fantasyWaiverHoldsTable.athleteId,
          fantasyWaiverClaimsTable.addAthleteId,
        ),
      ),
    )
    .where(
      and(
        eq(fantasyWaiverClaimsTable.leagueId, leagueId),
        eq(fantasyWaiverClaimsTable.status, "pending"),
        lte(fantasyWaiverHoldsTable.clearsAt, now),
      ),
    )
    .orderBy(
      asc(fantasyWaiverClaimsTable.rank),
      asc(fantasyWaiverClaimsTable.createdAt),
    );

  if (claims.length > 0) {
    const teams = await tx
      .select({
        id: fantasyTeamsTable.id,
        waiverPriority: fantasyTeamsTable.waiverPriority,
      })
      .from(fantasyTeamsTable)
      .where(eq(fantasyTeamsTable.leagueId, leagueId))
      .orderBy(asc(fantasyTeamsTable.waiverPriority));
    const rosters = new Map<string, RosterRow[]>();
    for (const team of teams) rosters.set(team.id, await rosterOf(tx, team.id));
    const positions = new Map<string, FantasyPosition>();
    for (const roster of rosters.values()) {
      for (const row of roster) positions.set(row.athleteId, row.position);
    }
    const athletes = await tx
      .select({
        id: athletesTable.id,
        name: athletesTable.name,
        position: athletesTable.fantasyPosition,
      })
      .from(athletesTable)
      .where(
        inArray(
          athletesTable.id,
          claims.map((claim) => claim.addAthleteId),
        ),
      );
    for (const athlete of athletes) {
      positions.set(athlete.id, athlete.position as FantasyPosition);
    }
    const slotsOf = new Map(
      [...rosters.values()].flat().map((row) => [row.athleteId, row.slot]),
    );

    const { outcomes, priority } = resolveWaivers({
      priority: teams.map((team) => team.id),
      claims,
      rosters: new Map(
        [...rosters].map(([teamId, roster]) => [
          teamId,
          roster.map((row) => row.athleteId),
        ]),
      ),
      fits: (_teamId, after) => {
        // Kept players keep their slots; new ones go where they'd fit.
        const occupied: LineupSlot[] = [];
        for (const id of after) {
          const slot = slotsOf.get(id);
          if (slot) occupied.push(slot);
        }
        for (const id of after.filter((id) => !slotsOf.has(id))) {
          const slot = openSlotFor(
            settings.rosterSlots,
            occupied,
            positions.get(id)!,
          );
          if (!slot) return false;
          occupied.push(slot);
        }
        return true;
      },
    });

    const byId = new Map(claims.map((claim) => [claim.id, claim]));
    const nameOf = new Map(
      athletes.map((athlete) => [athlete.id, athlete.name]),
    );
    const notices: NewNotification[] = [];
    for (const outcome of outcomes) {
      const claim = byId.get(outcome.claimId)!;
      const player = nameOf.get(claim.addAthleteId) ?? "A player";
      notices.push({
        teamId: claim.teamId,
        kind: "waiver",
        message: outcome.won
          ? `You claimed ${player} off waivers.`
          : `Your waiver claim for ${player} didn't go through.`,
        href: activityHref(leagueId),
      });
      if (outcome.won) {
        if (claim.dropAthleteId) {
          await removeFromTeam(tx, claim.teamId, [claim.dropAthleteId], now);
        }
        const athlete = athletes.find((a) => a.id === claim.addAthleteId)!;
        await addToTeam(tx, context, claim.teamId, {
          ...athlete,
          position: athlete.position as FantasyPosition,
        });
        await tx.insert(fantasyTransactionsTable).values({
          leagueId,
          teamId: claim.teamId,
          kind: "waiver",
          addedAthleteId: claim.addAthleteId,
          droppedAthleteId: claim.dropAthleteId,
        });
      }
      await tx
        .update(fantasyWaiverClaimsTable)
        .set({
          status: outcome.won ? "won" : "lost",
          reason: outcome.won ? null : outcome.reason,
          processedAt: now,
          updatedAt: sql`now()`,
        })
        .where(eq(fantasyWaiverClaimsTable.id, outcome.claimId));
    }
    await notifyTeams(tx, leagueId, notices);
    for (const [index, teamId] of priority.entries()) {
      await tx
        .update(fantasyTeamsTable)
        .set({ waiverPriority: index + 1, updatedAt: sql`now()` })
        .where(
          and(
            eq(fantasyTeamsTable.id, teamId),
            sql`${fantasyTeamsTable.waiverPriority} is distinct from ${index + 1}`,
          ),
        );
    }
  }

  // Players dropped by waiver winners were just put on waivers by nobody;
  // they're free agents now, like every other cleared player.
  await tx
    .delete(fantasyWaiverHoldsTable)
    .where(
      and(
        eq(fantasyWaiverHoldsTable.leagueId, leagueId),
        lte(fantasyWaiverHoldsTable.clearsAt, now),
      ),
    );
}

// ---------------------------------------------------------------------------
// Trades
// ---------------------------------------------------------------------------

export async function proposeTrade(input: {
  leagueId: string;
  userId: string;
  recipientTeamId: string;
  giveAthleteIds: string[];
  getAthleteIds: string[];
  message?: string;
  now: Date;
}): Promise<{ offerId: string }> {
  if (input.giveAthleteIds.length === 0 || input.getAthleteIds.length === 0) {
    throw new FantasyError(
      "invalid_trade",
      "A trade needs at least one player from each team.",
    );
  }
  return db.transaction(async (tx) => {
    const league = await lockSeasonLeague(
      tx,
      input.leagueId,
      input.userId,
      input.now,
    );
    if (input.recipientTeamId === league.teamId) {
      throw new FantasyError("invalid_trade", "You can't trade with yourself.");
    }
    const mine = await rosterOf(tx, league.teamId);
    const theirs = await rosterOf(tx, input.recipientTeamId);
    const owns = (roster: RosterRow[], ids: string[]) =>
      ids.every((id) => roster.some((row) => row.athleteId === id));
    if (
      !owns(mine, input.giveAthleteIds) ||
      !owns(theirs, input.getAthleteIds)
    ) {
      throw new FantasyError(
        "invalid_trade",
        "Every player in a trade has to be on one of the two teams.",
      );
    }
    const [offer] = await tx
      .insert(fantasyTradeOffersTable)
      .values({
        leagueId: input.leagueId,
        proposerTeamId: league.teamId,
        recipientTeamId: input.recipientTeamId,
        message: input.message?.trim() || null,
      })
      .returning({ id: fantasyTradeOffersTable.id });
    await tx.insert(fantasyTradeItemsTable).values([
      ...input.giveAthleteIds.map((athleteId) => ({
        offerId: offer!.id,
        athleteId,
        fromTeamId: league.teamId,
      })),
      ...input.getAthleteIds.map((athleteId) => ({
        offerId: offer!.id,
        athleteId,
        fromTeamId: input.recipientTeamId,
      })),
    ]);
    const names = await teamNames(tx, [league.teamId]);
    await notifyTeams(tx, input.leagueId, [
      {
        teamId: input.recipientTeamId,
        kind: "trade_offer",
        message: `${names.get(league.teamId) ?? "A team"} sent you a trade offer.`,
        href: activityHref(input.leagueId),
      },
    ]);
    return { offerId: offer!.id };
  });
}

async function setOfferStatus(tx: Tx, offerId: string, status: string) {
  await tx
    .update(fantasyTradeOffersTable)
    .set({ status, respondedAt: sql`now()`, updatedAt: sql`now()` })
    .where(eq(fantasyTradeOffersTable.id, offerId));
}

/**
 * The other team accepts or turns down an offer. An accepted trade happens at
 * once if every player is still where the offer had them, none of their games
 * has started, and both rosters have room.
 */
export async function respondToTrade(input: {
  offerId: string;
  userId: string;
  accept: boolean;
  now: Date;
}): Promise<void> {
  const [offer] = await db
    .select({
      leagueId: fantasyTradeOffersTable.leagueId,
      status: fantasyTradeOffersTable.status,
      proposerTeamId: fantasyTradeOffersTable.proposerTeamId,
      recipientTeamId: fantasyTradeOffersTable.recipientTeamId,
    })
    .from(fantasyTradeOffersTable)
    .where(eq(fantasyTradeOffersTable.id, input.offerId));
  if (!offer) throw new FantasyError("not_found", "No such trade offer.");

  /** "{Recipient} accepted your trade." to the team that made the offer. */
  const tellProposer = async (tx: Tx, what: string) => {
    const names = await teamNames(tx, [offer.recipientTeamId]);
    await notifyTeams(tx, offer.leagueId, [
      {
        teamId: offer.proposerTeamId,
        kind: "trade_answer",
        message: `${names.get(offer.recipientTeamId) ?? "The other team"} ${what}`,
        href: activityHref(offer.leagueId),
      },
    ]);
  };

  // A failed trade is recorded as failed even though the caller gets an error.
  const failure = await db
    .transaction(async (tx) => {
      const league = await lockSeasonLeague(
        tx,
        offer.leagueId,
        input.userId,
        input.now,
      );
      const [current] = await tx
        .select({ status: fantasyTradeOffersTable.status })
        .from(fantasyTradeOffersTable)
        .where(eq(fantasyTradeOffersTable.id, input.offerId));
      if (league.teamId !== offer.recipientTeamId) {
        throw new FantasyError("forbidden", "That offer isn't to your team.");
      }
      if (current?.status !== "pending") {
        throw new FantasyError("closed", "That offer has been settled.");
      }
      if (!input.accept) {
        await setOfferStatus(tx, input.offerId, "rejected");
        await tellProposer(tx, "turned down your trade offer.");
        return null;
      }

      const items = await tx
        .select({
          athleteId: fantasyTradeItemsTable.athleteId,
          fromTeamId: fantasyTradeItemsTable.fromTeamId,
          name: athletesTable.name,
          position: athletesTable.fantasyPosition,
          onTeam: fantasyRosterEntriesTable.teamId,
        })
        .from(fantasyTradeItemsTable)
        .innerJoin(
          athletesTable,
          eq(athletesTable.id, fantasyTradeItemsTable.athleteId),
        )
        .leftJoin(
          fantasyRosterEntriesTable,
          and(
            eq(fantasyRosterEntriesTable.leagueId, offer.leagueId),
            eq(
              fantasyRosterEntriesTable.athleteId,
              fantasyTradeItemsTable.athleteId,
            ),
          ),
        )
        .where(eq(fantasyTradeItemsTable.offerId, input.offerId));
      const moved = items.find((item) => item.onTeam !== item.fromTeamId);
      if (moved) {
        await setOfferStatus(tx, input.offerId, "failed");
        const reason = `${moved.name} has changed teams since the offer.`;
        await tellProposer(
          tx,
          `accepted your offer, but it fell through: ${reason}`,
        );
        return reason;
      }
      const locked = await lockedAthletes(
        tx,
        items.map((item) => item.athleteId),
        league.week,
        input.now,
      );
      const lockedItem = items.find((item) => locked.has(item.athleteId));
      if (lockedItem) {
        // Not a failure: the trade can go through once the week turns over.
        throw new FantasyError(
          "locked",
          `${lockedItem.name}'s game has started; accept after this week.`,
        );
      }

      for (const teamId of [offer.proposerTeamId, offer.recipientTeamId]) {
        await removeFromTeam(
          tx,
          teamId,
          items
            .filter((item) => item.fromTeamId === teamId)
            .map((item) => item.athleteId),
          input.now,
        );
      }
      try {
        for (const item of items) {
          const to =
            item.fromTeamId === offer.proposerTeamId
              ? offer.recipientTeamId
              : offer.proposerTeamId;
          await addToTeam(tx, league, to, {
            id: item.athleteId,
            name: item.name,
            position: item.position as FantasyPosition,
          });
        }
      } catch (error) {
        if (error instanceof FantasyError && error.code === "no_room") {
          // Undo the moves by rolling back, then record the failure apart.
          throw new TradeNoRoom(error.message);
        }
        throw error;
      }
      for (const teamId of [offer.proposerTeamId, offer.recipientTeamId]) {
        const gained = items.filter((item) => item.fromTeamId !== teamId);
        const lost = items.filter((item) => item.fromTeamId === teamId);
        await tx.insert(fantasyTransactionsTable).values(
          Array.from(
            { length: Math.max(gained.length, lost.length) },
            (_, index) => ({
              leagueId: offer.leagueId,
              teamId,
              kind: "trade",
              addedAthleteId: gained[index]?.athleteId ?? null,
              droppedAthleteId: lost[index]?.athleteId ?? null,
              tradeOfferId: input.offerId,
            }),
          ),
        );
      }
      await setOfferStatus(tx, input.offerId, "accepted");
      await tellProposer(tx, "accepted your trade.");
      return null;
    })
    .catch(async (error: unknown) => {
      if (!(error instanceof TradeNoRoom)) throw error;
      await db.transaction(async (tx) => {
        await setOfferStatus(tx, input.offerId, "failed");
        await tellProposer(
          tx,
          `accepted your offer, but it fell through: ${error.message}`,
        );
      });
      return error.message;
    });
  if (failure) throw new FantasyError("invalid_trade", failure);
}

class TradeNoRoom extends Error {}

export async function cancelTrade(input: {
  offerId: string;
  userId: string;
}): Promise<void> {
  const cancelled = await db
    .update(fantasyTradeOffersTable)
    .set({
      status: "cancelled",
      respondedAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(fantasyTradeOffersTable.id, input.offerId),
        eq(fantasyTradeOffersTable.status, "pending"),
        inArray(
          fantasyTradeOffersTable.proposerTeamId,
          db
            .select({ id: fantasyTeamsTable.id })
            .from(fantasyTeamsTable)
            .where(eq(fantasyTeamsTable.userId, input.userId)),
        ),
      ),
    )
    .returning({ id: fantasyTradeOffersTable.id });
  if (cancelled.length === 0) {
    throw new FantasyError(
      "not_found",
      "No pending offer of yours by that id.",
    );
  }
}

// ---------------------------------------------------------------------------
// Weeks: lineups, scores and playoffs
// ---------------------------------------------------------------------------

/**
 * Write this week's lineup for every in-season team that hasn't saved one,
 * from its roster slots, so moves later in the week can't rewrite who started.
 * Safe to run every hour.
 */
export async function snapshotLineups(now: Date): Promise<number> {
  const rows = await db
    .insert(fantasyLineupSlotsTable)
    .select(
      db
        .select({
          id: sql<string>`gen_random_uuid()::text`.as("id"),
          createdAt: sql<Date>`now()`.as("created_at"),
          updatedAt: sql<Date>`now()`.as("updated_at"),
          teamId: fantasyRosterEntriesTable.teamId,
          fantasyWeekId: fantasyWeeksTable.id,
          athleteId: fantasyRosterEntriesTable.athleteId,
          slot: fantasyRosterEntriesTable.slot,
        })
        .from(fantasyRosterEntriesTable)
        .innerJoin(
          fantasyLeaguesTable,
          eq(fantasyLeaguesTable.id, fantasyRosterEntriesTable.leagueId),
        )
        .innerJoin(
          fantasyWeeksTable,
          and(
            eq(fantasyWeeksTable.seasonId, fantasyLeaguesTable.seasonId),
            lte(fantasyWeeksTable.startsAt, now),
            gt(fantasyWeeksTable.endsAt, now),
          ),
        )
        .where(eq(fantasyLeaguesTable.status, "in_season")),
    )
    .onConflictDoNothing()
    .returning({ id: fantasyLineupSlotsTable.id });
  return rows.length;
}

/** Each team's starters' points for a week, in the league's scoring. */
async function teamWeekPoints(
  tx: Tx | Db,
  leagueId: string,
  fantasyWeekId: string,
  preset: string,
): Promise<Map<string, number>> {
  const rows = await tx
    .select({
      teamId: fantasyLineupSlotsTable.teamId,
      points: sql<number>`coalesce(sum(${athleteWeekPointsTable.points}), 0)`,
    })
    .from(fantasyLineupSlotsTable)
    .innerJoin(
      fantasyTeamsTable,
      eq(fantasyTeamsTable.id, fantasyLineupSlotsTable.teamId),
    )
    .leftJoin(
      athleteWeekPointsTable,
      and(
        eq(athleteWeekPointsTable.athleteId, fantasyLineupSlotsTable.athleteId),
        eq(
          athleteWeekPointsTable.fantasyWeekId,
          fantasyLineupSlotsTable.fantasyWeekId,
        ),
        eq(athleteWeekPointsTable.preset, preset),
      ),
    )
    .where(
      and(
        eq(fantasyTeamsTable.leagueId, leagueId),
        eq(fantasyLineupSlotsTable.fantasyWeekId, fantasyWeekId),
        ne(fantasyLineupSlotsTable.slot, "BENCH"),
      ),
    )
    .groupBy(fantasyLineupSlotsTable.teamId);
  return new Map(
    rows.map((row) => [row.teamId, Math.round(Number(row.points) * 100) / 100]),
  );
}

/**
 * Score every week that ended long enough ago, then seed the playoffs after
 * the regular season, play them out a round a week, and close the season.
 */
export async function finalizeWeeks(now: Date): Promise<number> {
  const due = await db
    .selectDistinct({
      leagueId: fantasyMatchupsTable.leagueId,
      fantasyWeekId: fantasyMatchupsTable.fantasyWeekId,
      number: fantasyWeeksTable.number,
    })
    .from(fantasyMatchupsTable)
    .innerJoin(
      fantasyWeeksTable,
      eq(fantasyWeeksTable.id, fantasyMatchupsTable.fantasyWeekId),
    )
    .innerJoin(
      fantasyLeaguesTable,
      eq(fantasyLeaguesTable.id, fantasyMatchupsTable.leagueId),
    )
    .where(
      and(
        eq(fantasyMatchupsTable.isFinal, false),
        eq(fantasyLeaguesTable.status, "in_season"),
        lte(
          fantasyWeeksTable.endsAt,
          new Date(now.getTime() - finalizeDelayMs),
        ),
      ),
    )
    .orderBy(asc(fantasyWeeksTable.number));
  for (const week of due) {
    await db.transaction(async (tx) => {
      await lock(tx, leagueLockKey(week.leagueId));
      await finalizeLeagueWeek(
        tx,
        week.leagueId,
        week.fantasyWeekId,
        week.number,
      );
    });
  }
  return due.length;
}

async function finalizeLeagueWeek(
  tx: Tx,
  leagueId: string,
  fantasyWeekId: string,
  weekNumber: number,
) {
  const [league] = await tx
    .select({
      seasonId: fantasyLeaguesTable.seasonId,
      settings: fantasyLeaguesTable.settings,
      lastRegularWeek: fantasyLeaguesTable.lastRegularWeek,
    })
    .from(fantasyLeaguesTable)
    .where(eq(fantasyLeaguesTable.id, leagueId));
  const settings = parseSettings(league!.settings);
  const points = await teamWeekPoints(
    tx,
    leagueId,
    fantasyWeekId,
    settings.scoringPreset,
  );
  const matchups = await tx
    .select({
      id: fantasyMatchupsTable.id,
      home: fantasyMatchupsTable.homeTeamId,
      away: fantasyMatchupsTable.awayTeamId,
      homeSeed: fantasyMatchupsTable.homeSeed,
      awaySeed: fantasyMatchupsTable.awaySeed,
      isPlayoff: fantasyMatchupsTable.isPlayoff,
    })
    .from(fantasyMatchupsTable)
    .where(
      and(
        eq(fantasyMatchupsTable.leagueId, leagueId),
        eq(fantasyMatchupsTable.fantasyWeekId, fantasyWeekId),
      ),
    );
  const games = matchups.map((game) => ({
    ...game,
    homePoints: points.get(game.home) ?? 0,
    awayPoints: game.away ? (points.get(game.away) ?? 0) : 0,
  }));
  for (const game of games) {
    await tx
      .update(fantasyMatchupsTable)
      .set({
        homePoints: game.homePoints,
        awayPoints: game.away ? game.awayPoints : null,
        isFinal: true,
        updatedAt: sql`now()`,
      })
      .where(eq(fantasyMatchupsTable.id, game.id));
  }
  const names = await teamNames(
    tx,
    games.flatMap((game) => (game.away ? [game.home, game.away] : [game.home])),
  );
  const href = `/fantasy/leagues/${leagueId}/matchup?week=${weekNumber}`;
  await notifyTeams(
    tx,
    leagueId,
    games.flatMap((game) =>
      game.away
        ? [
            weekResult(game.home, game.homePoints, game.away, game.awayPoints),
            weekResult(game.away, game.awayPoints, game.home, game.homePoints),
          ]
        : [],
    ),
  );
  function weekResult(
    teamId: string,
    mine: number,
    opponentId: string,
    theirs: number,
  ): NewNotification {
    const opponent = names.get(opponentId) ?? "your opponent";
    const score = `${mine.toFixed(1)}–${theirs.toFixed(1)}`;
    const verb = mine > theirs ? "beat" : mine < theirs ? "lost to" : "tied";
    return {
      teamId,
      kind: "week_result",
      message: `Week ${weekNumber}: you ${verb} ${opponent}, ${score}.`,
      href,
    };
  }

  const lastRegularWeek = league!.lastRegularWeek!;
  if (weekNumber < lastRegularWeek) return;

  let nextRound: PlayoffGame[] | null = null;
  if (weekNumber === lastRegularWeek) {
    if (settings.playoffTeams !== 0) {
      const teams = await tx
        .select({ id: fantasyTeamsTable.id })
        .from(fantasyTeamsTable)
        .where(eq(fantasyTeamsTable.leagueId, leagueId));
      const results = await tx
        .select({
          home: fantasyMatchupsTable.homeTeamId,
          away: fantasyMatchupsTable.awayTeamId,
          homePoints: fantasyMatchupsTable.homePoints,
          awayPoints: fantasyMatchupsTable.awayPoints,
        })
        .from(fantasyMatchupsTable)
        .where(
          and(
            eq(fantasyMatchupsTable.leagueId, leagueId),
            eq(fantasyMatchupsTable.isPlayoff, false),
            eq(fantasyMatchupsTable.isFinal, true),
          ),
        );
      const standings = computeStandings(
        teams.map((team) => team.id),
        results.map((row) => ({
          home: row.home,
          away: row.away,
          homePoints: row.homePoints ?? 0,
          awayPoints: row.awayPoints ?? 0,
        })),
      );
      nextRound = firstPlayoffRound(
        settings.playoffTeams,
        standings.map((row) => row.teamId),
      );
    }
  } else {
    nextRound = nextPlayoffRound(
      games
        .filter((game) => game.isPlayoff)
        .map((game) => ({
          home: game.home,
          away: game.away,
          homeSeed: game.homeSeed!,
          awaySeed: game.awaySeed,
          homePoints: game.homePoints,
          awayPoints: game.awayPoints,
        })),
    );
  }

  const [nextWeek] = nextRound
    ? await tx
        .select({ id: fantasyWeeksTable.id })
        .from(fantasyWeeksTable)
        .where(
          and(
            eq(fantasyWeeksTable.seasonId, league!.seasonId),
            eq(fantasyWeeksTable.number, weekNumber + 1),
          ),
        )
    : [];
  if (nextRound && nextWeek) {
    await tx
      .insert(fantasyMatchupsTable)
      .values(
        nextRound.map((game) => ({
          leagueId,
          fantasyWeekId: nextWeek.id,
          homeTeamId: game.home,
          awayTeamId: game.away,
          homeSeed: game.homeSeed,
          awaySeed: game.awaySeed,
          isPlayoff: true,
        })),
      )
      .onConflictDoNothing();
    return;
  }
  await tx
    .update(fantasyLeaguesTable)
    .set({ status: "complete", updatedAt: sql`now()` })
    .where(eq(fantasyLeaguesTable.id, leagueId));
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

async function memberTeamId(leagueId: string, userId: string) {
  const [team] = await db
    .select({ id: fantasyTeamsTable.id })
    .from(fantasyTeamsTable)
    .where(
      and(
        eq(fantasyTeamsTable.leagueId, leagueId),
        eq(fantasyTeamsTable.userId, userId),
      ),
    );
  return team?.id ?? null;
}

export type TeamRosterView = {
  teamId: string;
  name: string;
  isMine: boolean;
  players: (SchoolLogo & {
    athleteId: string;
    name: string;
    position: FantasyPosition;
    school: string | null;
    slot: LineupSlot;
    seasonPoints: number;
  })[];
};

/** Any member can see any team's roster, with season points so far. */
export async function getTeamRoster(input: {
  leagueId: string;
  teamId: string;
  userId: string;
}): Promise<TeamRosterView | null> {
  const myTeamId = await memberTeamId(input.leagueId, input.userId);
  if (!myTeamId) return null;
  const [team] = await db
    .select({
      name: fantasyTeamsTable.name,
      seasonId: fantasyLeaguesTable.seasonId,
      settings: fantasyLeaguesTable.settings,
    })
    .from(fantasyTeamsTable)
    .innerJoin(
      fantasyLeaguesTable,
      eq(fantasyLeaguesTable.id, fantasyTeamsTable.leagueId),
    )
    .where(
      and(
        eq(fantasyTeamsTable.id, input.teamId),
        eq(fantasyTeamsTable.leagueId, input.leagueId),
      ),
    );
  if (!team) return null;
  const preset = parseSettings(team.settings).scoringPreset;
  const players = await db
    .select({
      athleteId: athletesTable.id,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
      school: schoolsTable.shortName,
      ...schoolLogoColumns,
      slot: fantasyRosterEntriesTable.slot,
      seasonPoints: sql<number>`coalesce((
        select sum(p.points) from ${athleteWeekPointsTable} p
        join ${fantasyWeeksTable} w on w.id = p.fantasy_week_id
        where p.athlete_id = ${athletesTable.id}
          and p.preset = ${preset}
          and w.season_id = ${team.seasonId}
      ), 0)`,
    })
    .from(fantasyRosterEntriesTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyRosterEntriesTable.athleteId),
    )
    .leftJoin(schoolsTable, eq(schoolsTable.id, athletesTable.schoolId))
    .where(eq(fantasyRosterEntriesTable.teamId, input.teamId))
    .orderBy(asc(athletesTable.name));
  const order = ["QB", "RB", "WR", "TE", "FLEX", "K", "DST", "BENCH"];
  return {
    teamId: input.teamId,
    name: team.name,
    isMine: input.teamId === myTeamId,
    players: players
      .map((row) => ({
        ...row,
        position: row.position as FantasyPosition,
        slot: row.slot as LineupSlot,
        seasonPoints: Math.round(Number(row.seasonPoints) * 100) / 100,
      }))
      .sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot)),
  };
}

export type LeagueActivity = {
  myTeamId: string;
  transactions: {
    id: string;
    kind: string;
    teamName: string;
    added: string | null;
    dropped: string | null;
    createdAt: Date | null;
  }[];
  claims: {
    id: string;
    add: string;
    drop: string | null;
    status: string;
    reason: string | null;
  }[];
  trades: {
    id: string;
    status: string;
    proposerTeamId: string;
    recipientTeamId: string;
    proposer: string;
    recipient: string;
    message: string | null;
    items: { athleteId: string; name: string; fromTeamId: string }[];
  }[];
};

/** The league's recent moves, your claims, and trade offers you're part of. */
export async function getLeagueActivity(input: {
  leagueId: string;
  userId: string;
}): Promise<LeagueActivity | null> {
  const myTeamId = await memberTeamId(input.leagueId, input.userId);
  if (!myTeamId) return null;
  const added = alias(athletesTable, "added");
  const dropped = alias(athletesTable, "dropped");
  const transactions = await db
    .select({
      id: fantasyTransactionsTable.id,
      kind: fantasyTransactionsTable.kind,
      teamName: fantasyTeamsTable.name,
      added: added.name,
      dropped: dropped.name,
      createdAt: fantasyTransactionsTable.createdAt,
    })
    .from(fantasyTransactionsTable)
    .innerJoin(
      fantasyTeamsTable,
      eq(fantasyTeamsTable.id, fantasyTransactionsTable.teamId),
    )
    .leftJoin(added, eq(added.id, fantasyTransactionsTable.addedAthleteId))
    .leftJoin(
      dropped,
      eq(dropped.id, fantasyTransactionsTable.droppedAthleteId),
    )
    .where(eq(fantasyTransactionsTable.leagueId, input.leagueId))
    .orderBy(desc(fantasyTransactionsTable.createdAt))
    .limit(50);

  const claims = await db
    .select({
      id: fantasyWaiverClaimsTable.id,
      add: added.name,
      drop: dropped.name,
      status: fantasyWaiverClaimsTable.status,
      reason: fantasyWaiverClaimsTable.reason,
    })
    .from(fantasyWaiverClaimsTable)
    .innerJoin(added, eq(added.id, fantasyWaiverClaimsTable.addAthleteId))
    .leftJoin(dropped, eq(dropped.id, fantasyWaiverClaimsTable.dropAthleteId))
    .where(
      and(
        eq(fantasyWaiverClaimsTable.teamId, myTeamId),
        ne(fantasyWaiverClaimsTable.status, "cancelled"),
      ),
    )
    .orderBy(
      desc(sql`${fantasyWaiverClaimsTable.status} = 'pending'`),
      asc(fantasyWaiverClaimsTable.rank),
      desc(fantasyWaiverClaimsTable.createdAt),
    )
    .limit(20);

  const proposer = alias(fantasyTeamsTable, "proposer");
  const recipient = alias(fantasyTeamsTable, "recipient");
  const offers = await db
    .select({
      id: fantasyTradeOffersTable.id,
      status: fantasyTradeOffersTable.status,
      proposerTeamId: fantasyTradeOffersTable.proposerTeamId,
      recipientTeamId: fantasyTradeOffersTable.recipientTeamId,
      proposer: proposer.name,
      recipient: recipient.name,
      message: fantasyTradeOffersTable.message,
    })
    .from(fantasyTradeOffersTable)
    .innerJoin(
      proposer,
      eq(proposer.id, fantasyTradeOffersTable.proposerTeamId),
    )
    .innerJoin(
      recipient,
      eq(recipient.id, fantasyTradeOffersTable.recipientTeamId),
    )
    .where(
      and(
        eq(fantasyTradeOffersTable.leagueId, input.leagueId),
        or(
          eq(fantasyTradeOffersTable.proposerTeamId, myTeamId),
          eq(fantasyTradeOffersTable.recipientTeamId, myTeamId),
        ),
      ),
    )
    .orderBy(
      desc(sql`${fantasyTradeOffersTable.status} = 'pending'`),
      desc(fantasyTradeOffersTable.createdAt),
    )
    .limit(20);
  const items =
    offers.length === 0
      ? []
      : await db
          .select({
            offerId: fantasyTradeItemsTable.offerId,
            athleteId: fantasyTradeItemsTable.athleteId,
            name: athletesTable.name,
            fromTeamId: fantasyTradeItemsTable.fromTeamId,
          })
          .from(fantasyTradeItemsTable)
          .innerJoin(
            athletesTable,
            eq(athletesTable.id, fantasyTradeItemsTable.athleteId),
          )
          .where(
            inArray(
              fantasyTradeItemsTable.offerId,
              offers.map((offer) => offer.id),
            ),
          )
          .orderBy(asc(athletesTable.name));

  return {
    myTeamId,
    transactions,
    claims,
    trades: offers.map((offer) => ({
      ...offer,
      items: items
        .filter((item) => item.offerId === offer.id)
        .map(({ offerId: _offerId, ...item }) => item),
    })),
  };
}

export type MatchupSide = {
  teamId: string;
  name: string;
  seed: number | null;
  points: number;
  starters: (SchoolLogo & {
    athleteId: string;
    name: string;
    position: FantasyPosition;
    school: string | null;
    slot: LineupSlot;
    points: number | null;
  })[];
};

export type MatchupView = {
  week: { id: string; number: number; startsAt: Date; endsAt: Date };
  weeks: { number: number }[];
  isPlayoff: boolean;
  isFinal: boolean;
  /** The league's scoring preset: which live-points file to read. */
  preset: string;
  home: MatchupSide;
  away: MatchupSide | null;
};

/**
 * Your matchup for a week (the current one by default), with starters and
 * live points. Weeks before a lineup is saved show roster slots.
 */
export async function getMatchup(input: {
  leagueId: string;
  userId: string;
  weekNumber?: number;
  now: Date;
}): Promise<MatchupView | null> {
  const myTeamId = await memberTeamId(input.leagueId, input.userId);
  if (!myTeamId) return null;
  const [league] = await db
    .select({
      seasonId: fantasyLeaguesTable.seasonId,
      settings: fantasyLeaguesTable.settings,
    })
    .from(fantasyLeaguesTable)
    .where(eq(fantasyLeaguesTable.id, input.leagueId));
  const preset = parseSettings(league!.settings).scoringPreset;
  const games = await db
    .select({
      fantasyWeekId: fantasyMatchupsTable.fantasyWeekId,
      number: fantasyWeeksTable.number,
      startsAt: fantasyWeeksTable.startsAt,
      endsAt: fantasyWeeksTable.endsAt,
      homeTeamId: fantasyMatchupsTable.homeTeamId,
      awayTeamId: fantasyMatchupsTable.awayTeamId,
      homeSeed: fantasyMatchupsTable.homeSeed,
      awaySeed: fantasyMatchupsTable.awaySeed,
      isPlayoff: fantasyMatchupsTable.isPlayoff,
      isFinal: fantasyMatchupsTable.isFinal,
    })
    .from(fantasyMatchupsTable)
    .innerJoin(
      fantasyWeeksTable,
      eq(fantasyWeeksTable.id, fantasyMatchupsTable.fantasyWeekId),
    )
    .where(
      and(
        eq(fantasyMatchupsTable.leagueId, input.leagueId),
        or(
          eq(fantasyMatchupsTable.homeTeamId, myTeamId),
          eq(fantasyMatchupsTable.awayTeamId, myTeamId),
        ),
      ),
    )
    .orderBy(asc(fantasyWeeksTable.number));
  if (games.length === 0) return null;
  const game =
    (input.weekNumber === undefined
      ? (games.find((g) => g.endsAt > input.now) ?? games.at(-1))
      : games.find((g) => g.number === input.weekNumber)) ?? null;
  if (!game) return null;

  const teamIds = [game.homeTeamId, game.awayTeamId].flatMap((id) =>
    id ? [id] : [],
  );
  const teams = await db
    .select({ id: fantasyTeamsTable.id, name: fantasyTeamsTable.name })
    .from(fantasyTeamsTable)
    .where(inArray(fantasyTeamsTable.id, teamIds));
  // Saved lineup for the week where there is one, else roster slots.
  const starters = await db
    .select({
      teamId: fantasyRosterEntriesTable.teamId,
      athleteId: athletesTable.id,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
      school: schoolsTable.shortName,
      ...schoolLogoColumns,
      rosterSlot: fantasyRosterEntriesTable.slot,
      points: athleteWeekPointsTable.points,
    })
    .from(fantasyRosterEntriesTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyRosterEntriesTable.athleteId),
    )
    .leftJoin(schoolsTable, eq(schoolsTable.id, athletesTable.schoolId))
    .leftJoin(
      athleteWeekPointsTable,
      and(
        eq(athleteWeekPointsTable.athleteId, athletesTable.id),
        eq(athleteWeekPointsTable.fantasyWeekId, game.fantasyWeekId),
        eq(athleteWeekPointsTable.preset, preset),
      ),
    )
    .where(inArray(fantasyRosterEntriesTable.teamId, teamIds));
  const saved = await db
    .select({
      teamId: fantasyLineupSlotsTable.teamId,
      athleteId: athletesTable.id,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
      school: schoolsTable.shortName,
      ...schoolLogoColumns,
      slot: fantasyLineupSlotsTable.slot,
      points: athleteWeekPointsTable.points,
    })
    .from(fantasyLineupSlotsTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyLineupSlotsTable.athleteId),
    )
    .leftJoin(schoolsTable, eq(schoolsTable.id, athletesTable.schoolId))
    .leftJoin(
      athleteWeekPointsTable,
      and(
        eq(athleteWeekPointsTable.athleteId, athletesTable.id),
        eq(athleteWeekPointsTable.fantasyWeekId, game.fantasyWeekId),
        eq(athleteWeekPointsTable.preset, preset),
      ),
    )
    .where(
      and(
        inArray(fantasyLineupSlotsTable.teamId, teamIds),
        eq(fantasyLineupSlotsTable.fantasyWeekId, game.fantasyWeekId),
      ),
    );

  const order = ["QB", "RB", "WR", "TE", "FLEX", "K", "DST"];
  const side = (teamId: string, seed: number | null): MatchupSide => {
    const hasSaved = saved.some((row) => row.teamId === teamId);
    const rows = hasSaved
      ? saved.filter((row) => row.teamId === teamId)
      : starters
          .filter((row) => row.teamId === teamId)
          .map(({ rosterSlot, ...row }) => ({ ...row, slot: rosterSlot }));
    const list = rows
      .filter((row) => row.slot !== "BENCH")
      .map((row) => ({
        athleteId: row.athleteId,
        name: row.name,
        position: row.position as FantasyPosition,
        school: row.school,
        schoolLogo: row.schoolLogo,
        schoolLogoDark: row.schoolLogoDark,
        slot: row.slot as LineupSlot,
        points: row.points,
      }))
      .sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
    const total = list.reduce((sum, row) => sum + (row.points ?? 0), 0);
    return {
      teamId,
      name: teams.find((team) => team.id === teamId)!.name,
      seed,
      points: Math.round(total * 100) / 100,
      starters: list,
    };
  };

  return {
    week: {
      id: game.fantasyWeekId,
      number: game.number,
      startsAt: game.startsAt,
      endsAt: game.endsAt,
    },
    weeks: games.map((g) => ({ number: g.number })),
    isPlayoff: game.isPlayoff,
    isFinal: game.isFinal,
    preset,
    home: side(game.homeTeamId, game.homeSeed),
    away: game.awayTeamId ? side(game.awayTeamId, game.awaySeed) : null,
  };
}
