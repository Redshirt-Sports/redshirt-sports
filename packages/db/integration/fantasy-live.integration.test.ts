import {
  parseEspnBoxScore,
  type ScoreGame,
} from "@redshirt-sports/clients/scores";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import game from "../../clients/src/scores/__tests__/fixtures/espn-fcs-2026-boxscore-idst-und.json";
import { applyScoreboard, getLivePoints, runLiveScoring } from "../src/fantasy";
import type { Pool } from "../src/ratings/jobs/store";
import {
  athleteWeekPointsTable,
  fantasyWeeksTable,
  gamesTable,
  seasonsTable,
} from "../src/schema";
import { createPollWeekFixture, db, resetDatabase } from "./fixtures";

const EVENT = "401934096";
const KICKOFF = new Date("2026-11-28T19:00:00Z");
const at = (minutes: number) => new Date(KICKOFF.getTime() + minutes * 60_000);

let pool: Pick<Pool, "sportId" | "source">;
let fantasyWeekId: string;

const scoreboard = (
  status: ScoreGame["status"],
  home: number | null = null,
  away: number | null = null,
): ScoreGame[] => [
  {
    source: "espn",
    sourceGameId: EVENT,
    seasonType: 3,
    weekNumber: 1,
    kickoffAt: KICKOFF.toISOString(),
    neutralSite: false,
    overtime: false,
    status,
    home: { externalId: "155", name: "UND", shortName: "UND", score: home },
    away: { externalId: "304", name: "ISU", shortName: "ISU", score: away },
  },
];

function feeds(board: ScoreGame[]) {
  return {
    pool,
    fetchScoreboard: vi.fn(async () => board),
    fetchBoxScore: vi.fn(async () => parseEspnBoxScore(game, EVENT)),
  };
}

async function gameRow() {
  const [row] = await db
    .select({
      status: gamesTable.status,
      homeScore: gamesTable.homeScore,
      updatedAt: gamesTable.updatedAt,
    })
    .from(gamesTable)
    .where(eq(gamesTable.sourceGameId, EVENT));
  return row!;
}

beforeEach(async () => {
  await resetDatabase();
  const fixture = await createPollWeekFixture();
  pool = {
    sportId: fixture.sportId,
    source: {
      espnLeague: "football/college-football",
      scoreboardGroups: "81",
      regulationPeriods: 4,
      ncaaPath: null,
      levelGroups: { FCS: "81" },
    },
  };
  const [season] = await db
    .select({ id: seasonsTable.id })
    .from(seasonsTable)
    .where(eq(seasonsTable.sportId, fixture.sportId));
  await db.insert(gamesTable).values({
    seasonId: season!.id,
    weekId: fixture.weekIds[0]!,
    seasonType: 2,
    homeExternalId: "155",
    awayExternalId: "304",
    homeName: "North Dakota Fighting Hawks",
    awayName: "Idaho State Bengals",
    homeLevel: "FCS",
    awayLevel: "FCS",
    status: "scheduled",
    kickoffAt: KICKOFF,
    source: "espn",
    sourceGameId: EVENT,
    dedupeKey: "2026-11-28|155|304",
  });
  const [week] = await db
    .insert(fantasyWeeksTable)
    .values({
      seasonId: season!.id,
      number: 1,
      startsAt: new Date("2026-11-24T05:00:00Z"),
      endsAt: new Date("2026-12-01T05:00:00Z"),
      games: 1,
    })
    .returning({ id: fantasyWeeksTable.id });
  fantasyWeekId = week!.id;
});

describe("live scoring", () => {
  it("does nothing, and asks ESPN nothing, with no game near kickoff", async () => {
    const live = feeds(scoreboard("scheduled"));
    expect(await runLiveScoring({ now: at(-120), ...live })).toMatchObject({
      status: "idle",
      games: 0,
    });
    expect(await runLiveScoring({ now: at(7 * 60), ...live })).toMatchObject({
      status: "idle",
    });
    expect(live.fetchScoreboard).not.toHaveBeenCalled();
  });

  it("checks the scoreboard just before kickoff but reads no box score", async () => {
    const live = feeds(scoreboard("scheduled"));
    const result = await runLiveScoring({ now: at(-5), ...live });
    expect(live.fetchScoreboard).toHaveBeenCalledWith("2026-11-28");
    expect(live.fetchBoxScore).not.toHaveBeenCalled();
    expect(result.status).toBe("idle");
  });

  it("scores a game in progress and refreshes only that week's file", async () => {
    const live = feeds(scoreboard("in_progress", 14, 7));
    const result = await runLiveScoring({ now: at(60), ...live });
    expect(result).toMatchObject({
      status: "live",
      games: 1,
      fantasyWeekIds: [fantasyWeekId],
    });
    expect(result.athletes).toBeGreaterThan(0);
    expect(await gameRow()).toMatchObject({
      status: "in_progress",
      homeScore: 14,
    });
    const points = await getLivePoints({ fantasyWeekId, preset: "ppr" });
    expect(Object.keys(points)).toHaveLength(result.athletes);

    // Nothing new in the box score: nothing rescored, no file to refresh.
    const again = await runLiveScoring({ now: at(61), ...live });
    expect(again).toMatchObject({
      status: "live",
      games: 1,
      athletes: 0,
      fantasyWeekIds: [],
    });
  });

  it("reads a final box score for a while, then leaves it to the corrections pull", async () => {
    await runLiveScoring({ now: at(60), ...feeds(scoreboard("in_progress")) });
    const final = feeds(scoreboard("final", 41, 38));
    await runLiveScoring({ now: at(210), ...final });
    expect(final.fetchBoxScore).toHaveBeenCalledTimes(1);
    expect((await gameRow()).updatedAt).toEqual(at(210));

    await runLiveScoring({ now: at(225), ...final });
    expect(final.fetchBoxScore).toHaveBeenCalledTimes(2);
    const later = await runLiveScoring({ now: at(240), ...final });
    expect(final.fetchBoxScore).toHaveBeenCalledTimes(2);
    expect(later.status).toBe("idle");
  });

  it("still reads live games when the scoreboard fails", async () => {
    await runLiveScoring({ now: at(60), ...feeds(scoreboard("in_progress")) });
    const live = feeds([]);
    live.fetchScoreboard.mockRejectedValueOnce(new Error("ESPN down"));
    const result = await runLiveScoring({ now: at(70), ...live });
    expect(live.fetchBoxScore).toHaveBeenCalledTimes(1);
    expect(result.failures).toEqual([
      { sourceGameId: "scoreboard:2026-11-28", error: "ESPN down" },
    ]);
  });

  it("reports a failed box score and carries on", async () => {
    const live = feeds(scoreboard("in_progress"));
    live.fetchBoxScore.mockRejectedValueOnce(new Error("timeout"));
    const result = await runLiveScoring({ now: at(60), ...live });
    expect(result).toMatchObject({
      status: "live",
      games: 0,
      failures: [{ sourceGameId: EVENT, error: "timeout" }],
    });
  });
});

describe("applyScoreboard", () => {
  it("writes only games that changed, and only games already stored", async () => {
    const board = [
      ...scoreboard("in_progress", 7, 0),
      { ...scoreboard("in_progress")[0]!, sourceGameId: "unknown" },
    ];
    expect(await applyScoreboard(board, at(30))).toBe(1);
    expect(await applyScoreboard(board, at(31))).toBe(0);
    expect((await gameRow()).updatedAt).toEqual(at(30));
    expect(await applyScoreboard([], at(32))).toBe(0);
    expect(
      await applyScoreboard(
        [{ ...scoreboard("final")[0]!, source: "ncaa" }],
        at(32),
      ),
    ).toBe(0);
  });
});

describe("getLivePoints", () => {
  it("is empty for a week nobody has scored in", async () => {
    expect(await getLivePoints({ fantasyWeekId, preset: "ppr" })).toEqual({});
    const rows = await db
      .select({ id: athleteWeekPointsTable.id })
      .from(athleteWeekPointsTable);
    expect(rows).toHaveLength(0);
  });
});
