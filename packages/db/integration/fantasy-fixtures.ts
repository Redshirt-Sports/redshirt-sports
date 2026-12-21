import { randomUUID } from "node:crypto";
import {
  DEFAULT_LEAGUE_SETTINGS,
  type LeagueSettings,
} from "@redshirt-sports/fantasy/league";
import type { FantasyPosition } from "@redshirt-sports/fantasy/roster";
import { eq } from "drizzle-orm";
import { expect } from "vitest";

import { createLeague, FantasyError, joinLeague } from "../src/fantasy";
import {
  athletesTable,
  athleteWeekPointsTable,
  fantasyWeeksTable,
  seasonsTable,
  usersTable,
} from "../src/schema";
import { createPollWeekFixture, db, type PollWeekFixture } from "./fixtures";

/** Tuesdays from 2026-09-01; 04:00Z is midnight Eastern. */
export const weekStart = (index: number) =>
  new Date(Date.UTC(2026, 8, 1 + index * 7, 4));
export const BEFORE_SEASON = new Date("2026-08-20T12:00:00Z");

export type FantasySeason = PollWeekFixture & {
  seasonId: string;
  fantasyWeekIds: string[];
};

/** A season with `weeks` fantasy weeks. */
export async function createFantasySeason(weeks = 6): Promise<FantasySeason> {
  const fixture = await createPollWeekFixture();
  const [season] = await db
    .select({ id: seasonsTable.id })
    .from(seasonsTable)
    .where(eq(seasonsTable.sportId, fixture.sportId));
  const rows = await db
    .insert(fantasyWeeksTable)
    .values(
      Array.from({ length: weeks }, (_, index) => ({
        seasonId: season!.id,
        number: index + 1,
        startsAt: weekStart(index),
        endsAt: weekStart(index + 1),
        games: 40,
      })),
    )
    .returning({ id: fantasyWeeksTable.id });
  return {
    ...fixture,
    seasonId: season!.id,
    fantasyWeekIds: rows.map((row) => row.id),
  };
}

export async function createFantasyUser() {
  const id = `user_${randomUUID()}`;
  await db
    .insert(usersTable)
    .values({ id, firstName: "Fan", lastName: "Tasy" });
  return id;
}

/** Four rounds: QB, RB, WR, K and one bench spot. */
export const SMALL_LEAGUE: LeagueSettings = {
  ...DEFAULT_LEAGUE_SETTINGS,
  teamCount: 4,
  playoffTeams: 0,
  pickSeconds: 60,
  rosterSlots: {
    QB: 1,
    RB: 1,
    WR: 1,
    TE: 0,
    FLEX: 0,
    K: 1,
    DST: 0,
    BENCH: 1,
  },
};

export async function leagueWith(
  season: FantasySeason,
  teams: number,
  settings: LeagueSettings = SMALL_LEAGUE,
) {
  const commissioner = await createFantasyUser();
  const league = await createLeague({
    userId: commissioner,
    seasonId: season.seasonId,
    name: "Integration League",
    teamName: "Commish",
    settings,
  });
  const members = [commissioner];
  for (let index = 1; index < teams; index += 1) {
    const userId = await createFantasyUser();
    await joinLeague({
      userId,
      inviteCode: league.inviteCode,
      teamName: `Team ${index}`,
    });
    members.push(userId);
  }
  return { ...league, commissioner, members };
}

export async function expectFantasyError(
  promise: Promise<unknown>,
  code: string,
) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(FantasyError);
  expect((error as FantasyError).code).toBe(code);
}

/**
 * Athletes named `<POS><n>` ("RB3"), ranked by week-1 points so the best of
 * each position has the lowest number. Returns ids by name.
 */
export async function createAthletePool(
  season: FantasySeason,
  counts: Partial<Record<FantasyPosition, number>>,
  options: { team?: (name: string) => string; preset?: string } = {},
): Promise<Record<string, string>> {
  const specs = Object.entries(counts).flatMap(([position, count]) =>
    Array.from({ length: count }, (_, index) => ({
      position: position as FantasyPosition,
      name: `${position}${index + 1}`,
      points: 100 - index * 5 - (position === "K" ? 50 : 0),
    })),
  );
  const rows = await db
    .insert(athletesTable)
    .values(
      specs.map((spec) => ({
        sportId: season.sportId,
        kind: spec.position === "DST" ? "team_defense" : "player",
        provider: "espn",
        externalId: `it-${spec.name}-${randomUUID()}`,
        name: spec.name,
        position: spec.position,
        fantasyPosition: spec.position,
        teamExternalId: options.team?.(spec.name) ?? "999",
      })),
    )
    .returning({ id: athletesTable.id, name: athletesTable.name });
  const ids = Object.fromEntries(rows.map((row) => [row.name, row.id]));
  await db.insert(athleteWeekPointsTable).values(
    specs.map((spec) => ({
      athleteId: ids[spec.name]!,
      fantasyWeekId: season.fantasyWeekIds[0]!,
      preset: options.preset ?? SMALL_LEAGUE.scoringPreset,
      points: spec.points,
      games: 1,
    })),
  );
  return ids;
}
