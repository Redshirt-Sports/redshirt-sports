import { and, asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import {
  addDropAthlete,
  cancelTrade,
  cancelWaiverClaim,
  claimOffWaivers,
  countUnreadNotifications,
  FINALIZE_DELAY_HOURS,
  finalizeWeeks,
  getLeagueActivity,
  getLeagueForMember,
  getLeagueSchedule,
  getMatchup,
  getTeamRoster,
  listFreeAgents,
  listNotifications,
  lockLeague,
  markNotificationsRead,
  nextWaiverRun,
  processWaivers,
  proposeTrade,
  respondToTrade,
  saveLineup,
  snapshotLineups,
} from "../src/fantasy";
import {
  athletesTable,
  athleteWeekPointsTable,
  fantasyDraftsTable,
  fantasyLeaguesTable,
  fantasyLineupSlotsTable,
  fantasyMatchupsTable,
  fantasyRosterEntriesTable,
  fantasyTeamsTable,
  fantasyWaiverClaimsTable,
  fantasyWaiverHoldsTable,
  gamesTable,
} from "../src/schema";
import {
  BEFORE_SEASON,
  createAthletePool,
  createFantasySeason,
  createFantasyUser,
  expectFantasyError,
  type FantasySeason,
  leagueWith,
  SMALL_LEAGUE,
  weekStart,
} from "./fantasy-fixtures";
import { db, resetDatabase } from "./fixtures";

let season: FantasySeason;
let ids: Record<string, string>;

const hours = (n: number) => n * 60 * 60 * 1000;
/** Wednesday of week 1, before any game. */
const MIDWEEK = new Date(weekStart(0).getTime() + hours(30));
const afterFinalize = (weekIndex: number) =>
  new Date(
    weekStart(weekIndex + 1).getTime() + hours(FINALIZE_DELAY_HOURS + 1),
  );

beforeEach(async () => {
  await resetDatabase();
  season = await createFantasySeason();
  // QB1 and RB1 play for team 155; everyone else for 999.
  ids = await createAthletePool(
    season,
    { QB: 6, RB: 6, WR: 6, K: 6 },
    { team: (name) => (name === "QB1" || name === "RB1" ? "155" : "999") },
  );
});

/**
 * Four teams past the draft. Team i (draft order) has QB, RB, WR and K number
 * i + 1 in their starting slots, and an open bench spot.
 */
async function inSeasonLeague(settings = SMALL_LEAGUE) {
  const league = await leagueWith(season, 4, settings);
  await lockLeague({
    leagueId: league.leagueId,
    userId: league.commissioner,
    now: BEFORE_SEASON,
  });
  await db
    .update(fantasyDraftsTable)
    .set({ status: "complete" })
    .where(eq(fantasyDraftsTable.leagueId, league.leagueId));
  await db
    .update(fantasyLeaguesTable)
    .set({ status: "in_season" })
    .where(eq(fantasyLeaguesTable.id, league.leagueId));
  const teams = await db
    .select({
      id: fantasyTeamsTable.id,
      userId: fantasyTeamsTable.userId,
      waiverPriority: fantasyTeamsTable.waiverPriority,
    })
    .from(fantasyTeamsTable)
    .where(eq(fantasyTeamsTable.leagueId, league.leagueId))
    .orderBy(asc(fantasyTeamsTable.draftPosition));
  for (const [index, team] of teams.entries()) {
    await db.insert(fantasyRosterEntriesTable).values(
      (["QB", "RB", "WR", "K"] as const).map((slot) => ({
        leagueId: league.leagueId,
        teamId: team.id,
        athleteId: ids[`${slot}${index + 1}`]!,
        slot,
      })),
    );
  }
  return { ...league, teams };
}

async function rosterNames(teamId: string) {
  const rows = await db
    .select({ name: athletesTable.name, slot: fantasyRosterEntriesTable.slot })
    .from(fantasyRosterEntriesTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyRosterEntriesTable.athleteId),
    )
    .where(eq(fantasyRosterEntriesTable.teamId, teamId));
  return rows.map((row) => `${row.name}:${row.slot}`).sort();
}

async function addGame(kickoffAt: Date, status = "scheduled") {
  await db.insert(gamesTable).values({
    seasonId: season.seasonId,
    weekId: season.weekIds[0]!,
    seasonType: 2,
    homeExternalId: "155",
    awayExternalId: "304",
    homeName: "North Dakota Fighting Hawks",
    awayName: "Idaho State Bengals",
    homeShortName: "North Dakota",
    awayShortName: "Idaho State",
    homeLevel: "FCS",
    awayLevel: "FCS",
    status,
    kickoffAt,
    source: "espn",
    sourceGameId: `it-season-${kickoffAt.getTime()}`,
    dedupeKey: `${kickoffAt.toISOString()}|155|304`,
  });
}

/** A manager's notices, newest first, as plain messages. */
async function inbox(userId: string) {
  return (await listNotifications({ userId })).map((notice) => notice.message);
}

describe("free agents", () => {
  it("lists only unrostered athletes, best first", async () => {
    const league = await inSeasonLeague();
    const agents = await listFreeAgents({
      leagueId: league.leagueId,
      userId: league.members[0]!,
    });
    expect(agents.map((a) => a.name)).not.toContain("QB1");
    expect(agents[0]).toMatchObject({ name: "QB5", points: 80 });
    expect(
      (
        await listFreeAgents({
          leagueId: league.leagueId,
          userId: league.members[0]!,
          position: "K",
          search: "k6",
        })
      ).map((a) => a.name),
    ).toEqual(["K6"]);
    expect(
      await listFreeAgents({
        leagueId: league.leagueId,
        userId: await createFantasyUser(),
      }),
    ).toEqual([]);
  });

  it("adds to the open bench, then needs a drop, which goes on waivers", async () => {
    const league = await inSeasonLeague();
    const [me] = league.teams;
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: me!.userId,
      addAthleteId: ids.RB5!,
      now: MIDWEEK,
    });
    await expectFantasyError(
      addDropAthlete({
        leagueId: league.leagueId,
        userId: me!.userId,
        addAthleteId: ids.RB6!,
        now: MIDWEEK,
      }),
      "no_room",
    );
    await expectFantasyError(
      addDropAthlete({
        leagueId: league.leagueId,
        userId: me!.userId,
        addAthleteId: ids.QB2!,
        now: MIDWEEK,
      }),
      "unavailable",
    );
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: me!.userId,
      addAthleteId: ids.RB6!,
      dropAthleteId: ids.RB5!,
      now: MIDWEEK,
    });
    expect(await rosterNames(me!.id)).toEqual([
      "K1:K",
      "QB1:QB",
      "RB1:RB",
      "RB6:BENCH",
      "WR1:WR",
    ]);

    // RB5 waits on waivers until the week is scored.
    const [hold] = await db
      .select({ clearsAt: fantasyWaiverHoldsTable.clearsAt })
      .from(fantasyWaiverHoldsTable);
    expect(hold?.clearsAt).toEqual(
      new Date(weekStart(1).getTime() + hours(FINALIZE_DELAY_HOURS)),
    );
    await expectFantasyError(
      addDropAthlete({
        leagueId: league.leagueId,
        userId: league.teams[1]!.userId,
        addAthleteId: ids.RB5!,
        now: MIDWEEK,
      }),
      "on_waivers",
    );
    const activity = await getLeagueActivity({
      leagueId: league.leagueId,
      userId: me!.userId,
    });
    expect(
      activity?.transactions.map((t) => [t.kind, t.added, t.dropped]),
    ).toEqual(
      expect.arrayContaining([
        ["add", "RB5", null],
        ["add", "RB6", "RB5"],
      ]),
    );
  });

  it("drops without adding, and refuses players not on the team", async () => {
    const league = await inSeasonLeague();
    const [me] = league.teams;
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: me!.userId,
      dropAthleteId: ids.K1!,
      now: MIDWEEK,
    });
    expect(await rosterNames(me!.id)).not.toContain("K1:K");
    await expectFantasyError(
      addDropAthlete({
        leagueId: league.leagueId,
        userId: me!.userId,
        dropAthleteId: ids.K2!,
        now: MIDWEEK,
      }),
      "unavailable",
    );
    await expectFantasyError(
      addDropAthlete({
        leagueId: league.leagueId,
        userId: me!.userId,
        now: MIDWEEK,
      }),
      "unavailable",
    );
    await expectFantasyError(
      addDropAthlete({
        leagueId: league.leagueId,
        userId: await createFantasyUser(),
        dropAthleteId: ids.K1!,
        now: MIDWEEK,
      }),
      "forbidden",
    );
  });

  it("won't move a player whose game has started", async () => {
    const league = await inSeasonLeague();
    const kickoff = new Date(weekStart(0).getTime() + hours(4 * 24));
    await addGame(kickoff);
    await expectFantasyError(
      addDropAthlete({
        leagueId: league.leagueId,
        userId: league.teams[0]!.userId,
        dropAthleteId: ids.RB1!,
        now: new Date(kickoff.getTime() + 1000),
      }),
      "locked",
    );
    // Before kickoff it's fine.
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: league.teams[0]!.userId,
      dropAthleteId: ids.RB1!,
      now: MIDWEEK,
    });
  });

  it("opens roster moves only in season", async () => {
    const league = await leagueWith(season, 4);
    await expectFantasyError(
      addDropAthlete({
        leagueId: league.leagueId,
        userId: league.commissioner,
        addAthleteId: ids.QB6!,
        now: MIDWEEK,
      }),
      "closed",
    );
  });
});

describe("waivers", () => {
  it("gives a contested player to the top priority, which drops to last", async () => {
    const league = await inSeasonLeague();
    const [first, , , last] = league.teams;
    // Draft order 1 has the worst waiver priority.
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: first!.userId,
      dropAthleteId: ids.WR1!,
      now: MIDWEEK,
    });
    for (const team of [first!, last!]) {
      await claimOffWaivers({
        leagueId: league.leagueId,
        userId: team.userId,
        addAthleteId: ids.WR1!,
        now: MIDWEEK,
      });
    }
    await expectFantasyError(
      claimOffWaivers({
        leagueId: league.leagueId,
        userId: first!.userId,
        addAthleteId: ids.WR6!,
        now: MIDWEEK,
      }),
      "unavailable",
    );
    await expectFantasyError(
      claimOffWaivers({
        leagueId: league.leagueId,
        userId: first!.userId,
        addAthleteId: ids.WR1!,
        dropAthleteId: ids.WR2!,
        now: MIDWEEK,
      }),
      "unavailable",
    );

    expect(await processWaivers(MIDWEEK)).toBe(0);
    const runAt = afterFinalize(0);
    expect(await processWaivers(runAt)).toBe(1);
    expect(await rosterNames(last!.id)).toContain("WR1:BENCH");
    const claims = await db
      .select({
        teamId: fantasyWaiverClaimsTable.teamId,
        status: fantasyWaiverClaimsTable.status,
        reason: fantasyWaiverClaimsTable.reason,
      })
      .from(fantasyWaiverClaimsTable);
    expect(claims).toEqual(
      expect.arrayContaining([
        { teamId: last!.id, status: "won", reason: null },
        { teamId: first!.id, status: "lost", reason: "taken" },
      ]),
    );
    const priorities = await db
      .select({
        id: fantasyTeamsTable.id,
        waiverPriority: fantasyTeamsTable.waiverPriority,
      })
      .from(fantasyTeamsTable)
      .where(eq(fantasyTeamsTable.leagueId, league.leagueId));
    expect(
      priorities.find((team) => team.id === last!.id)?.waiverPriority,
    ).toBe(4);
    expect(
      await db
        .select({ id: fantasyWaiverHoldsTable.athleteId })
        .from(fantasyWaiverHoldsTable),
    ).toEqual([]);
    expect(await processWaivers(runAt)).toBe(0);
    expect(await inbox(last!.userId)).toEqual(["You claimed WR1 off waivers."]);
    expect(await inbox(first!.userId)).toEqual([
      "Your waiver claim for WR1 didn't go through.",
    ]);
  });

  it("lets a team cancel its own pending claim only", async () => {
    const league = await inSeasonLeague();
    const [first, second] = league.teams;
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: first!.userId,
      dropAthleteId: ids.WR1!,
      now: MIDWEEK,
    });
    await claimOffWaivers({
      leagueId: league.leagueId,
      userId: second!.userId,
      addAthleteId: ids.WR1!,
      dropAthleteId: ids.WR2!,
      now: MIDWEEK,
    });
    const [claim] = await db
      .select({ id: fantasyWaiverClaimsTable.id })
      .from(fantasyWaiverClaimsTable);
    await expectFantasyError(
      cancelWaiverClaim({ claimId: claim!.id, userId: first!.userId }),
      "not_found",
    );
    const activity = await getLeagueActivity({
      leagueId: league.leagueId,
      userId: second!.userId,
    });
    expect(activity?.claims).toEqual([
      expect.objectContaining({ add: "WR1", drop: "WR2", status: "pending" }),
    ]);
    await cancelWaiverClaim({ claimId: claim!.id, userId: second!.userId });
    await processWaivers(afterFinalize(0));
    expect(await rosterNames(second!.id)).toContain("WR2:WR");
  });

  it("swaps a dropped player in when the claim names one", async () => {
    const league = await inSeasonLeague();
    const [first, second] = league.teams;
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: first!.userId,
      dropAthleteId: ids.WR1!,
      now: MIDWEEK,
    });
    await claimOffWaivers({
      leagueId: league.leagueId,
      userId: second!.userId,
      addAthleteId: ids.WR1!,
      dropAthleteId: ids.WR2!,
      now: MIDWEEK,
    });
    await processWaivers(afterFinalize(0));
    expect(await rosterNames(second!.id)).toEqual([
      "K2:K",
      "QB2:QB",
      "RB2:RB",
      "WR1:WR",
    ]);
  });

  it("schedules waivers after the week's scoring, or two days out", () => {
    const weeks = [
      {
        id: "w1",
        number: 1,
        startsAt: weekStart(0),
        endsAt: weekStart(1),
        games: 1,
        firstKickoffAt: null,
      },
    ];
    expect(nextWaiverRun(weeks, MIDWEEK)).toEqual(
      new Date(weekStart(1).getTime() + hours(FINALIZE_DELAY_HOURS)),
    );
    const late = afterFinalize(3);
    expect(nextWaiverRun(weeks, late)).toEqual(
      new Date(late.getTime() + hours(48)),
    );
  });
});

describe("trades", () => {
  it("swaps players when the other team accepts", async () => {
    const league = await inSeasonLeague();
    const [a, b] = league.teams;
    const { offerId } = await proposeTrade({
      leagueId: league.leagueId,
      userId: a!.userId,
      recipientTeamId: b!.id,
      giveAthleteIds: [ids.WR1!],
      getAthleteIds: [ids.WR2!],
      message: " Fair? ",
      now: MIDWEEK,
    });
    await expectFantasyError(
      respondToTrade({
        offerId,
        userId: a!.userId,
        accept: true,
        now: MIDWEEK,
      }),
      "forbidden",
    );
    const activity = await getLeagueActivity({
      leagueId: league.leagueId,
      userId: b!.userId,
    });
    expect(activity?.trades).toEqual([
      expect.objectContaining({
        status: "pending",
        message: "Fair?",
        items: [
          { athleteId: ids.WR1, name: "WR1", fromTeamId: a!.id },
          { athleteId: ids.WR2, name: "WR2", fromTeamId: b!.id },
        ],
      }),
    ]);
    await respondToTrade({
      offerId,
      userId: b!.userId,
      accept: true,
      now: MIDWEEK,
    });
    expect(await rosterNames(a!.id)).toContain("WR2:WR");
    expect(await rosterNames(b!.id)).toContain("WR1:WR");
    await expectFantasyError(
      respondToTrade({
        offerId,
        userId: b!.userId,
        accept: true,
        now: MIDWEEK,
      }),
      "closed",
    );
    const after = await getLeagueActivity({
      leagueId: league.leagueId,
      userId: a!.userId,
    });
    expect(after?.transactions.filter((t) => t.kind === "trade")).toHaveLength(
      2,
    );
    expect(await inbox(b!.userId)).toEqual([
      expect.stringMatching(/ sent you a trade offer\.$/),
    ]);
    expect(await inbox(a!.userId)).toEqual([
      expect.stringMatching(/ accepted your trade\.$/),
    ]);
  });

  it("checks offers and lets either side end them", async () => {
    const league = await inSeasonLeague();
    const [a, b] = league.teams;
    const offer = {
      leagueId: league.leagueId,
      userId: a!.userId,
      recipientTeamId: b!.id,
      now: MIDWEEK,
    };
    await expectFantasyError(
      proposeTrade({ ...offer, giveAthleteIds: [], getAthleteIds: [ids.WR2!] }),
      "invalid_trade",
    );
    await expectFantasyError(
      proposeTrade({
        ...offer,
        giveAthleteIds: [ids.WR2!],
        getAthleteIds: [ids.WR1!],
      }),
      "invalid_trade",
    );
    await expectFantasyError(
      proposeTrade({
        ...offer,
        recipientTeamId: a!.id,
        giveAthleteIds: [ids.WR1!],
        getAthleteIds: [ids.WR2!],
      }),
      "invalid_trade",
    );
    const rejected = await proposeTrade({
      ...offer,
      giveAthleteIds: [ids.WR1!],
      getAthleteIds: [ids.WR2!],
    });
    await respondToTrade({
      offerId: rejected.offerId,
      userId: b!.userId,
      accept: false,
      now: MIDWEEK,
    });
    const cancelled = await proposeTrade({
      ...offer,
      giveAthleteIds: [ids.WR1!],
      getAthleteIds: [ids.WR2!],
    });
    await expectFantasyError(
      cancelTrade({ offerId: cancelled.offerId, userId: b!.userId }),
      "not_found",
    );
    await cancelTrade({ offerId: cancelled.offerId, userId: a!.userId });
    expect(await inbox(a!.userId)).toEqual([
      expect.stringMatching(/ turned down your trade offer\.$/),
    ]);
    await expectFantasyError(
      respondToTrade({
        offerId: "00000000-0000-0000-0000-000000000000",
        userId: b!.userId,
        accept: true,
        now: MIDWEEK,
      }),
      "not_found",
    );
    expect(await rosterNames(a!.id)).toContain("WR1:WR");
  });

  it("fails a trade whose players moved or don't fit", async () => {
    const league = await inSeasonLeague();
    const [a, b] = league.teams;
    const moved = await proposeTrade({
      leagueId: league.leagueId,
      userId: a!.userId,
      recipientTeamId: b!.id,
      giveAthleteIds: [ids.WR1!],
      getAthleteIds: [ids.WR2!],
      now: MIDWEEK,
    });
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: a!.userId,
      dropAthleteId: ids.WR1!,
      now: MIDWEEK,
    });
    await expectFantasyError(
      respondToTrade({
        offerId: moved.offerId,
        userId: b!.userId,
        accept: true,
        now: MIDWEEK,
      }),
      "invalid_trade",
    );

    // Two kickers for one: team b has one bench spot for the extra kicker,
    // but not two players in return for one.
    const crowded = await proposeTrade({
      leagueId: league.leagueId,
      userId: b!.userId,
      recipientTeamId: league.teams[2]!.id,
      giveAthleteIds: [ids.QB2!],
      getAthleteIds: [ids.QB3!, ids.K3!],
      now: MIDWEEK,
    });
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: b!.userId,
      addAthleteId: ids.RB6!,
      now: MIDWEEK,
    });
    await expectFantasyError(
      respondToTrade({
        offerId: crowded.offerId,
        userId: league.teams[2]!.userId,
        accept: true,
        now: MIDWEEK,
      }),
      "invalid_trade",
    );
    expect(await rosterNames(b!.id)).toContain("QB2:QB");
    const activity = await getLeagueActivity({
      leagueId: league.leagueId,
      userId: b!.userId,
    });
    expect(activity?.trades.map((t) => t.status)).toEqual(["failed", "failed"]);
    expect(await inbox(a!.userId)).toEqual([
      expect.stringMatching(
        / accepted your offer, but it fell through: WR1 has changed teams since the offer\.$/,
      ),
    ]);
    expect((await inbox(b!.userId))[0]).toMatch(
      / accepted your offer, but it fell through: /,
    );
  });

  it("waits for a started game to finish the week", async () => {
    const league = await inSeasonLeague();
    const [a, b] = league.teams;
    const kickoff = new Date(weekStart(0).getTime() + hours(4 * 24));
    await addGame(kickoff, "in_progress");
    const { offerId } = await proposeTrade({
      leagueId: league.leagueId,
      userId: a!.userId,
      recipientTeamId: b!.id,
      giveAthleteIds: [ids.QB1!],
      getAthleteIds: [ids.QB2!],
      now: MIDWEEK,
    });
    await expectFantasyError(
      respondToTrade({
        offerId,
        userId: b!.userId,
        accept: true,
        now: new Date(kickoff.getTime() + 1000),
      }),
      "locked",
    );
    // Still pending: it can go through later.
    const activity = await getLeagueActivity({
      leagueId: league.leagueId,
      userId: a!.userId,
    });
    expect(activity?.trades[0]?.status).toBe("pending");
  });
});

describe("weeks", () => {
  it("snapshots lineups, scores the week and keeps late moves out of it", async () => {
    const league = await inSeasonLeague();
    const [a] = league.teams;
    expect(await snapshotLineups(BEFORE_SEASON)).toBe(0);
    expect(await snapshotLineups(MIDWEEK)).toBe(16);
    expect(await snapshotLineups(MIDWEEK)).toBe(0);

    // A player added midweek joins this week's lineup on the bench.
    await addDropAthlete({
      leagueId: league.leagueId,
      userId: a!.userId,
      addAthleteId: ids.QB5!,
      now: MIDWEEK,
    });
    const week1 = await db
      .select({ slot: fantasyLineupSlotsTable.slot })
      .from(fantasyLineupSlotsTable)
      .where(
        and(
          eq(fantasyLineupSlotsTable.teamId, a!.id),
          eq(fantasyLineupSlotsTable.athleteId, ids.QB5!),
        ),
      );
    expect(week1).toEqual([{ slot: "BENCH" }]);

    const matchup = await getMatchup({
      leagueId: league.leagueId,
      userId: a!.userId,
      now: MIDWEEK,
    });
    expect(matchup?.week.number).toBe(1);
    expect(matchup?.home.starters).toHaveLength(4);
    // QB1 100 + RB1 100 + WR1 100 + K1 50.
    const mine = matchup?.home.teamId === a!.id ? matchup.home : matchup?.away;
    expect(mine?.points).toBe(350);

    // Nothing is scored until the corrections are in.
    expect(await finalizeWeeks(new Date(weekStart(1).getTime() + 1))).toBe(0);
    expect(await finalizeWeeks(afterFinalize(0))).toBe(1);
    const schedule = await getLeagueSchedule(league.leagueId);
    const game = schedule.find(
      (row) =>
        row.week === 1 &&
        (row.homeTeamId === a!.id || row.awayTeamId === a!.id),
    )!;
    expect(game.isFinal).toBe(true);
    expect(game.homeTeamId === a!.id ? game.homePoints : game.awayPoints).toBe(
      350,
    );
    expect(await finalizeWeeks(afterFinalize(0))).toBe(0);

    // Every manager hears how their week went, once.
    const notices = await listNotifications({ userId: a!.userId });
    expect(notices).toEqual([
      expect.objectContaining({
        kind: "week_result",
        message: expect.stringMatching(
          /^Week 1: you (beat|lost to|tied) .+, 350\.0–\d+\.\d\.$/,
        ),
        href: `/fantasy/leagues/${league.leagueId}/matchup?week=1`,
        leagueName: "Integration League",
        read: false,
      }),
    ]);
    expect(await countUnreadNotifications(a!.userId)).toBe(1);
    expect(
      await markNotificationsRead({ userId: a!.userId, now: MIDWEEK }),
    ).toBe(1);
    expect(await countUnreadNotifications(a!.userId)).toBe(0);
    expect((await listNotifications({ userId: a!.userId }))[0]?.read).toBe(
      true,
    );
  });

  it("uses a saved lineup and leaves the bench out", async () => {
    const league = await inSeasonLeague();
    const [a] = league.teams;
    // Bench the kicker for week 1.
    await saveLineup({
      teamId: a!.id,
      userId: a!.userId,
      fantasyWeekId: season.fantasyWeekIds[0]!,
      entries: [
        { athleteId: ids.QB1!, slot: "QB" },
        { athleteId: ids.RB1!, slot: "RB" },
        { athleteId: ids.WR1!, slot: "WR" },
        { athleteId: ids.K1!, slot: "BENCH" },
      ],
      now: BEFORE_SEASON,
    });
    await snapshotLineups(MIDWEEK);
    await finalizeWeeks(afterFinalize(0));
    const schedule = await getLeagueSchedule(league.leagueId);
    const game = schedule.find(
      (row) =>
        row.week === 1 &&
        (row.homeTeamId === a!.id || row.awayTeamId === a!.id),
    )!;
    // QB, RB and WR at 100 each; the benched kicker's 50 doesn't count.
    expect(game.homeTeamId === a!.id ? game.homePoints : game.awayPoints).toBe(
      300,
    );
  });

  it("seeds the playoffs, plays them out and closes the season", async () => {
    const league = await inSeasonLeague({ ...SMALL_LEAGUE, playoffTeams: 4 });
    // Six weeks: four regular, two of playoffs.
    for (let week = 0; week < 4; week += 1) {
      await snapshotLineups(new Date(weekStart(week).getTime() + hours(30)));
    }
    expect(await finalizeWeeks(afterFinalize(3))).toBe(4);
    const playoffs = await db
      .select({
        homeSeed: fantasyMatchupsTable.homeSeed,
        awaySeed: fantasyMatchupsTable.awaySeed,
        week: fantasyMatchupsTable.fantasyWeekId,
      })
      .from(fantasyMatchupsTable)
      .where(eq(fantasyMatchupsTable.isPlayoff, true));
    expect(playoffs.map((g) => [g.homeSeed, g.awaySeed]).sort()).toEqual([
      [1, 4],
      [2, 3],
    ]);
    expect(new Set(playoffs.map((g) => g.week))).toEqual(
      new Set([season.fantasyWeekIds[4]]),
    );

    await snapshotLineups(new Date(weekStart(4).getTime() + hours(30)));
    // Week 5's points decide the semifinals: the top two seeds' starters.
    expect(await finalizeWeeks(afterFinalize(4))).toBe(1);
    const final = await db
      .select({
        homeSeed: fantasyMatchupsTable.homeSeed,
        awaySeed: fantasyMatchupsTable.awaySeed,
      })
      .from(fantasyMatchupsTable)
      .where(eq(fantasyMatchupsTable.fantasyWeekId, season.fantasyWeekIds[5]!));
    // Every week but the first scores zero, so the better seeds advance.
    expect(final).toEqual([{ homeSeed: 1, awaySeed: 2 }]);

    await snapshotLineups(new Date(weekStart(5).getTime() + hours(30)));
    expect(await finalizeWeeks(afterFinalize(5))).toBe(1);
    const view = await getLeagueForMember({
      leagueId: league.leagueId,
      userId: league.commissioner,
    });
    expect(view?.status).toBe("complete");
    expect(await finalizeWeeks(afterFinalize(5))).toBe(0);
  });

  it("closes a league without playoffs after the regular season", async () => {
    const league = await inSeasonLeague();
    expect(await finalizeWeeks(afterFinalize(5))).toBe(6);
    const view = await getLeagueForMember({
      leagueId: league.leagueId,
      userId: league.commissioner,
    });
    expect(view?.status).toBe("complete");
  });

  it("shows any week of your schedule, and nothing to outsiders", async () => {
    const league = await inSeasonLeague();
    const [a] = league.teams;
    const week3 = await getMatchup({
      leagueId: league.leagueId,
      userId: a!.userId,
      weekNumber: 3,
      now: MIDWEEK,
    });
    expect(week3?.week.number).toBe(3);
    expect(week3?.weeks.map((w) => w.number)).toEqual([1, 2, 3, 4, 5, 6]);
    // No saved lineup: roster slots, no points that week.
    const mine = week3?.home.teamId === a!.id ? week3.home : week3?.away;
    expect(mine?.points).toBe(0);
    expect(
      await getMatchup({
        leagueId: league.leagueId,
        userId: a!.userId,
        weekNumber: 9,
        now: MIDWEEK,
      }),
    ).toBeNull();
    expect(
      await getMatchup({
        leagueId: league.leagueId,
        userId: await createFantasyUser(),
        now: MIDWEEK,
      }),
    ).toBeNull();
    // After the season, the last week.
    expect(
      (
        await getMatchup({
          leagueId: league.leagueId,
          userId: a!.userId,
          now: afterFinalize(6),
        })
      )?.week.number,
    ).toBe(6);
  });

  it("shows any team's roster with season points", async () => {
    const league = await inSeasonLeague();
    const [a, b] = league.teams;
    await db.insert(athleteWeekPointsTable).values({
      athleteId: ids.QB2!,
      fantasyWeekId: season.fantasyWeekIds[1]!,
      preset: SMALL_LEAGUE.scoringPreset,
      points: 12.5,
      games: 1,
    });
    const roster = await getTeamRoster({
      leagueId: league.leagueId,
      teamId: b!.id,
      userId: a!.userId,
    });
    expect(roster).toMatchObject({ isMine: false });
    expect(
      roster?.players.map((p) => [p.name, p.slot, p.seasonPoints]),
    ).toEqual([
      ["QB2", "QB", 107.5],
      ["RB2", "RB", 95],
      ["WR2", "WR", 95],
      ["K2", "K", 45],
    ]);
    expect(
      await getTeamRoster({
        leagueId: league.leagueId,
        teamId: b!.id,
        userId: await createFantasyUser(),
      }),
    ).toBeNull();
    expect(
      await getTeamRoster({
        leagueId: league.leagueId,
        teamId: "00000000-0000-0000-0000-000000000000",
        userId: a!.userId,
      }),
    ).toBeNull();
  });
});
