import { randomUUID } from "node:crypto";
import { DEFAULT_LEAGUE_SETTINGS } from "@redshirt-sports/fantasy/league";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import {
  createLeague,
  FantasyError,
  getLeagueForMember,
  getLeagueSchedule,
  getLineup,
  joinLeague,
  listLeaguesForUser,
  lockLeague,
  saveLineup,
} from "../src/fantasy";
import {
  athletesTable,
  fantasyLeaguesTable,
  fantasyRosterEntriesTable,
  fantasyWeeksTable,
  gamesTable,
  seasonsTable,
  usersTable,
} from "../src/schema";
import {
  createPollWeekFixture,
  db,
  type PollWeekFixture,
  resetDatabase,
} from "./fixtures";

let fixture: PollWeekFixture;
let seasonId: string;
let weekIds: string[];

// Six fantasy weeks, Tuesdays from 2026-09-01 (04:00Z is midnight EDT).
const weekStart = (index: number) =>
  new Date(Date.UTC(2026, 8, 1 + index * 7, 4));
const BEFORE_SEASON = new Date("2026-08-20T12:00:00Z");

async function createUser() {
  const id = `user_${randomUUID()}`;
  await db
    .insert(usersTable)
    .values({ id, firstName: "Fan", lastName: "Tasy" });
  return id;
}

async function leagueWith(teams: number, settings = DEFAULT_LEAGUE_SETTINGS) {
  const commissioner = await createUser();
  const league = await createLeague({
    userId: commissioner,
    seasonId,
    name: "Integration League",
    teamName: "Commish",
    settings,
  });
  const members = [commissioner];
  for (let index = 1; index < teams; index += 1) {
    const userId = await createUser();
    await joinLeague({
      userId,
      inviteCode: league.inviteCode,
      teamName: `Team ${index}`,
    });
    members.push(userId);
  }
  return { ...league, commissioner, members };
}

async function expectFantasyError(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(FantasyError);
  expect((error as FantasyError).code).toBe(code);
}

beforeEach(async () => {
  await resetDatabase();
  fixture = await createPollWeekFixture();
  const [season] = await db
    .select({ id: seasonsTable.id })
    .from(seasonsTable)
    .where(eq(seasonsTable.sportId, fixture.sportId));
  seasonId = season!.id;
  const weeks = await db
    .insert(fantasyWeeksTable)
    .values(
      Array.from({ length: 6 }, (_, index) => ({
        seasonId,
        number: index + 1,
        startsAt: weekStart(index),
        endsAt: weekStart(index + 1),
        games: 40,
      })),
    )
    .returning({ id: fantasyWeeksTable.id });
  weekIds = weeks.map((week) => week.id);
});

describe("joining a league", () => {
  it("lists the league for its commissioner and members", async () => {
    const league = await leagueWith(3);
    const mine = await listLeaguesForUser(league.commissioner);
    expect(mine).toEqual([
      expect.objectContaining({
        id: league.leagueId,
        teams: 3,
        isCommissioner: true,
        teamName: "Commish",
      }),
    ]);
    const view = await getLeagueForMember({
      leagueId: league.leagueId,
      userId: league.members[1]!,
    });
    expect(view?.isCommissioner).toBe(false);
    expect(view?.teams).toHaveLength(3);
    const outsider = await createUser();
    expect(
      await getLeagueForMember({ leagueId: league.leagueId, userId: outsider }),
    ).toBeNull();
  });

  it("accepts the code however it's typed, once per user", async () => {
    const league = await leagueWith(1);
    const userId = await createUser();
    const sloppy = `${league.inviteCode.slice(0, 4).toLowerCase()}-${league.inviteCode.slice(4)}`;
    await joinLeague({ userId, inviteCode: sloppy, teamName: "Sloppy" });
    await expectFantasyError(
      joinLeague({ userId, inviteCode: league.inviteCode, teamName: "Again" }),
      "already_member",
    );
    await expectFantasyError(
      joinLeague({ userId, inviteCode: "NOPE2345", teamName: "Lost" }),
      "not_found",
    );
  });

  it("never lets simultaneous joins overfill the league", async () => {
    const league = await leagueWith(1, {
      ...DEFAULT_LEAGUE_SETTINGS,
      teamCount: 4,
    });
    const joiners = await Promise.all(
      Array.from({ length: 6 }, () => createUser()),
    );
    const results = await Promise.allSettled(
      joiners.map((userId) =>
        joinLeague({
          userId,
          inviteCode: league.inviteCode,
          teamName: "Racer",
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    const rejected = results.flatMap((r) =>
      r.status === "rejected" ? [r.reason as FantasyError] : [],
    );
    expect(rejected.map((error) => error.code)).toEqual([
      "full",
      "full",
      "full",
    ]);
  });
});

describe("locking a league", () => {
  it("draws a draft order and schedules the regular season before the playoffs", async () => {
    const league = await leagueWith(5);
    const locked = await lockLeague({
      leagueId: league.leagueId,
      userId: league.commissioner,
      now: BEFORE_SEASON,
    });
    // Six weeks, two for a four-team playoff.
    expect(locked).toEqual({ firstWeek: 1, lastRegularWeek: 4 });

    const view = await getLeagueForMember({
      leagueId: league.leagueId,
      userId: league.commissioner,
    });
    expect(view?.status).toBe("drafting");
    expect(view?.teams.map((team) => team.draftPosition)).toEqual([
      1, 2, 3, 4, 5,
    ]);

    const schedule = await getLeagueSchedule(league.leagueId);
    expect(new Set(schedule.map((row) => row.week))).toEqual(
      new Set([1, 2, 3, 4]),
    );
    for (const week of [1, 2, 3, 4]) {
      const games = schedule.filter((row) => row.week === week);
      // Five teams: two games and one bye each week.
      expect(games).toHaveLength(3);
      expect(games.filter((row) => row.awayTeamId === null)).toHaveLength(1);
      const teams = games.flatMap((row) =>
        row.awayTeamId ? [row.homeTeamId, row.awayTeamId] : [row.homeTeamId],
      );
      expect(new Set(teams).size).toBe(5);
    }

    await expectFantasyError(
      joinLeague({
        userId: await createUser(),
        inviteCode: league.inviteCode,
        teamName: "Late",
      }),
      "closed",
    );
  });

  it("only schedules weeks that haven't started", async () => {
    const league = await leagueWith(4, {
      ...DEFAULT_LEAGUE_SETTINGS,
      playoffTeams: 0,
    });
    const locked = await lockLeague({
      leagueId: league.leagueId,
      userId: league.commissioner,
      now: new Date("2026-09-10T12:00:00Z"),
    });
    expect(locked).toEqual({ firstWeek: 3, lastRegularWeek: 6 });
  });

  it("is the commissioner's call, needs four teams and happens once", async () => {
    const small = await leagueWith(3);
    await expectFantasyError(
      lockLeague({
        leagueId: small.leagueId,
        userId: small.members[1]!,
        now: BEFORE_SEASON,
      }),
      "forbidden",
    );
    await expectFantasyError(
      lockLeague({
        leagueId: small.leagueId,
        userId: small.commissioner,
        now: BEFORE_SEASON,
      }),
      "too_few_teams",
    );
    const full = await leagueWith(4);
    const lock = () =>
      lockLeague({
        leagueId: full.leagueId,
        userId: full.commissioner,
        now: BEFORE_SEASON,
      });
    const results = await Promise.allSettled([lock(), lock()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await getLeagueSchedule(full.leagueId)).toHaveLength(8);
  });
});

describe("lineups", () => {
  let teamId: string;
  let owner: string;
  let ids: Record<string, string>;
  const KICKOFF = new Date("2026-09-05T19:00:00Z");

  beforeEach(async () => {
    const league = await leagueWith(4);
    owner = league.commissioner;
    const view = await getLeagueForMember({
      leagueId: league.leagueId,
      userId: owner,
    });
    teamId = view!.myTeamId;
    await db
      .update(fantasyLeaguesTable)
      .set({ status: "in_season" })
      .where(eq(fantasyLeaguesTable.id, league.leagueId));

    // Two quarterbacks: one plays in week 1 (team 155), one has the week off.
    const athletes = await db
      .insert(athletesTable)
      .values(
        [
          ["qb-early", "Early Quarterback", "QB", "155"],
          ["qb-bye", "Bye Quarterback", "QB", "999"],
          ["rb-early", "Early Back", "RB", "155"],
        ].map(([externalId, name, position, team]) => ({
          sportId: fixture.sportId,
          kind: "player",
          provider: "espn",
          externalId: externalId!,
          name: name!,
          position: position!,
          fantasyPosition: position!,
          teamExternalId: team!,
        })),
      )
      .returning({
        id: athletesTable.id,
        externalId: athletesTable.externalId,
      });
    ids = Object.fromEntries(athletes.map((a) => [a.externalId, a.id]));
    await db.insert(fantasyRosterEntriesTable).values([
      {
        leagueId: league.leagueId,
        teamId,
        athleteId: ids["qb-early"]!,
        slot: "QB",
      },
      {
        leagueId: league.leagueId,
        teamId,
        athleteId: ids["qb-bye"]!,
        slot: "BENCH",
      },
      {
        leagueId: league.leagueId,
        teamId,
        athleteId: ids["rb-early"]!,
        slot: "RB",
      },
    ]);
    await db.insert(gamesTable).values({
      seasonId,
      weekId: fixture.weekIds[0]!,
      seasonType: 2,
      homeExternalId: "155",
      awayExternalId: "304",
      homeName: "North Dakota Fighting Hawks",
      awayName: "Idaho State Bengals",
      homeShortName: "North Dakota",
      awayShortName: "Idaho State",
      homeLevel: "FCS",
      awayLevel: "FCS",
      status: "scheduled",
      kickoffAt: KICKOFF,
      source: "espn",
      sourceGameId: "it-lineup-game",
      dedupeKey: "2026-09-05|155|304",
    });
  });

  const swap = {
    qbBye: () => [
      { athleteId: ids["qb-early"]!, slot: "BENCH" as const },
      { athleteId: ids["qb-bye"]!, slot: "QB" as const },
      { athleteId: ids["rb-early"]!, slot: "RB" as const },
    ],
  };

  it("starts from the roster slots and shows each player's game", async () => {
    const lineup = await getLineup({
      teamId,
      userId: owner,
      fantasyWeekId: weekIds[0]!,
      now: BEFORE_SEASON,
    });
    const early = lineup.find((p) => p.athleteId === ids["qb-early"]);
    expect(early).toMatchObject({
      slot: "QB",
      locked: false,
      game: { opponent: "Idaho State", home: true },
    });
    expect(lineup.find((p) => p.athleteId === ids["qb-bye"])?.game).toBeNull();
  });

  it("saves a lineup before kickoff and carries it to the roster", async () => {
    await saveLineup({
      teamId,
      userId: owner,
      fantasyWeekId: weekIds[0]!,
      entries: swap.qbBye(),
      now: BEFORE_SEASON,
    });
    const week1 = await getLineup({
      teamId,
      userId: owner,
      fantasyWeekId: weekIds[0]!,
      now: BEFORE_SEASON,
    });
    expect(week1.find((p) => p.athleteId === ids["qb-bye"])?.slot).toBe("QB");
    // Week 2 has no saved lineup, so it inherits the roster's new slots.
    const week2 = await getLineup({
      teamId,
      userId: owner,
      fantasyWeekId: weekIds[1]!,
      now: BEFORE_SEASON,
    });
    expect(week2.find((p) => p.athleteId === ids["qb-bye"])?.slot).toBe("QB");
  });

  it("won't move a player whose game has kicked off", async () => {
    const during = new Date(KICKOFF.getTime() + 60_000);
    await expectFantasyError(
      saveLineup({
        teamId,
        userId: owner,
        fantasyWeekId: weekIds[0]!,
        entries: swap.qbBye(),
        now: during,
      }),
      "invalid_lineup",
    );
    // Moving only players whose games haven't started is fine.
    await saveLineup({
      teamId,
      userId: owner,
      fantasyWeekId: weekIds[0]!,
      entries: [
        { athleteId: ids["qb-early"]!, slot: "QB" },
        { athleteId: ids["qb-bye"]!, slot: "BENCH" },
        { athleteId: ids["rb-early"]!, slot: "RB" },
      ],
      now: during,
    });
  });

  it("rejects lineups that break the slots or leave out a player", async () => {
    await expectFantasyError(
      saveLineup({
        teamId,
        userId: owner,
        fantasyWeekId: weekIds[0]!,
        entries: [
          { athleteId: ids["qb-early"]!, slot: "QB" },
          { athleteId: ids["qb-bye"]!, slot: "QB" },
          { athleteId: ids["rb-early"]!, slot: "RB" },
        ],
        now: BEFORE_SEASON,
      }),
      "invalid_lineup",
    );
    await expectFantasyError(
      saveLineup({
        teamId,
        userId: owner,
        fantasyWeekId: weekIds[0]!,
        entries: swap.qbBye().slice(0, 2),
        now: BEFORE_SEASON,
      }),
      "invalid_lineup",
    );
  });

  it("is only the owner's to see and set", async () => {
    const stranger = await createUser();
    await expectFantasyError(
      getLineup({
        teamId,
        userId: stranger,
        fantasyWeekId: weekIds[0]!,
        now: BEFORE_SEASON,
      }),
      "forbidden",
    );
  });
});
