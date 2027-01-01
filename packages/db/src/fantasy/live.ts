import {
  type BoxScore,
  fetchEspnBoxScore,
  fetchEspnScoreboard,
  type ScoreGame,
} from "@redshirt-sports/clients/scores";
import { and, eq, gte, inArray, lte, notInArray, or, sql } from "drizzle-orm";

import { primaryDb as db } from "../client";
import { loadExternalIdMap } from "../ratings/jobs/membership";
import { getPool, type Pool } from "../ratings/jobs/store";
import { athleteWeekPointsTable, gamesTable } from "../schema";
import { mapLimit } from "./identity";
import { recomputeWeekPoints, storeBoxScore } from "./stats";
import { loadFantasyWeeks, weekFor } from "./weeks";

/** A game is watched from just before kickoff until this long after it. */
const LIVE_WINDOW_HOURS = 6;
/** Kickoffs this close count as live, so the first points aren't a poll late. */
const PREGAME_MINUTES = 10;
/**
 * After a game goes final its box score is fetched for this long, to pick up
 * ESPN's last few updates. Later corrections come from the Sunday and Tuesday
 * re-pulls.
 */
const FINAL_GRACE_MINUTES = 20;

const HOUR = 3_600_000;
const MINUTE = 60_000;

/** Only what live scoring reads; whole-row selects ship every column added later. */
const liveGameColumns = {
  id: gamesTable.id,
  seasonId: gamesTable.seasonId,
  weekId: gamesTable.weekId,
  kickoffAt: gamesTable.kickoffAt,
  status: gamesTable.status,
  updatedAt: gamesTable.updatedAt,
  sourceGameId: gamesTable.sourceGameId,
  homeExternalId: gamesTable.homeExternalId,
  awayExternalId: gamesTable.awayExternalId,
  homeLevel: gamesTable.homeLevel,
  awayLevel: gamesTable.awayLevel,
  homeName: gamesTable.homeName,
  awayName: gamesTable.awayName,
};

type LiveGame = {
  [K in keyof typeof liveGameColumns]: (typeof gamesTable.$inferSelect)[K];
};

/** FCS games from just before kickoff to LIVE_WINDOW_HOURS after it. */
async function gamesInWindow(now: Date): Promise<LiveGame[]> {
  return db
    .select(liveGameColumns)
    .from(gamesTable)
    .where(
      and(
        eq(gamesTable.source, "espn"),
        gte(
          gamesTable.kickoffAt,
          new Date(now.getTime() - LIVE_WINDOW_HOURS * HOUR),
        ),
        lte(
          gamesTable.kickoffAt,
          new Date(now.getTime() + PREGAME_MINUTES * MINUTE),
        ),
        notInArray(gamesTable.status, ["postponed", "cancelled"]),
        or(eq(gamesTable.homeLevel, "FCS"), eq(gamesTable.awayLevel, "FCS")),
      ),
    );
}

const easternDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Eastern dates (YYYY-MM-DD) holding these kickoffs: ESPN's scoreboard days. */
function scoreboardDates(games: readonly LiveGame[]): string[] {
  const dates = new Set<string>();
  for (const game of games) {
    if (game.kickoffAt) dates.add(easternDate.format(game.kickoffAt));
  }
  return [...dates].sort();
}

/**
 * Write the scoreboard's status and score onto games already stored. New
 * games are left to the daily schedule sync, which knows each team's level.
 * Only games that changed are written, and their updated_at becomes `now`.
 */
export async function applyScoreboard(
  games: readonly ScoreGame[],
  now: Date,
): Promise<number> {
  const rows = games.filter((game) => game.source === "espn");
  if (rows.length === 0) return 0;
  const values = sql.join(
    rows.map(
      (game) =>
        sql`(${game.sourceGameId}::text, ${game.status}::text, ${game.home.score}::int, ${game.away.score}::int, ${game.overtime}::boolean)`,
    ),
    sql`, `,
  );
  const changed = await db.execute<{ id: string }>(sql`
    update ${gamesTable} as g
    set status = v.status,
      home_score = v.home_score,
      away_score = v.away_score,
      overtime = v.overtime,
      updated_at = ${now.toISOString()}::timestamptz
    from (values ${values}) as v(source_game_id, status, home_score, away_score, overtime)
    where g.source = 'espn'
      and g.source_game_id = v.source_game_id
      and (g.status, g.home_score, g.away_score, g.overtime)
        is distinct from (v.status, v.home_score, v.away_score, v.overtime)
    returning g.id
  `);
  return changed.length;
}

export type LiveScoringResult = {
  status: "idle" | "live";
  /** Games whose box score was read this run. */
  games: number;
  /** Athletes rescored. */
  athletes: number;
  /** Fantasy weeks whose points changed: their live JSON needs refreshing. */
  fantasyWeekIds: string[];
  failures: { sourceGameId: string; error: string }[];
};

const IDLE: LiveScoringResult = {
  status: "idle",
  games: 0,
  athletes: 0,
  fantasyWeekIds: [],
  failures: [],
};

/**
 * One live-scoring pass, run every minute on game days. With no FCS game near
 * kickoff or under way it costs one indexed query and stops. Otherwise it
 * reads ESPN's scoreboard for the day, stores status changes, then reads the
 * box score of every game in progress or just finished, and rescores only the
 * athletes whose lines changed.
 */
export async function runLiveScoring(input: {
  now: Date;
  /** Only the sport and the ESPN feed are read. */
  pool?: Pick<Pool, "sportId" | "source">;
  fetchScoreboard?: (date: string) => Promise<ScoreGame[]>;
  fetchBoxScore?: (sourceGameId: string) => Promise<BoxScore>;
  concurrency?: number;
}): Promise<LiveScoringResult> {
  const { now } = input;
  const window = await gamesInWindow(now);
  if (window.length === 0) return IDLE;

  const pool = input.pool ?? (await getPool("football", "fcs"));
  const fetchScoreboard =
    input.fetchScoreboard ??
    (async (date: string) =>
      (
        await fetchEspnScoreboard({
          espnLeague: pool.source.espnLeague,
          groups: pool.source.scoreboardGroups,
          regulationPeriods: pool.source.regulationPeriods,
          query: { date },
        })
      ).games);
  const fetchBox = input.fetchBoxScore ?? ((id) => fetchEspnBoxScore(id));
  const failures: LiveScoringResult["failures"] = [];

  let scoreboardChanged = 0;
  for (const date of scoreboardDates(window)) {
    try {
      scoreboardChanged += await applyScoreboard(
        await fetchScoreboard(date),
        now,
      );
    } catch (error) {
      // Box scores of games already known to be live still get read.
      failures.push({
        sourceGameId: `scoreboard:${date}`,
        error: message(error),
      });
    }
  }

  const ids = window.map((game) => game.id);
  const current =
    scoreboardChanged > 0
      ? await db
          .select(liveGameColumns)
          .from(gamesTable)
          .where(inArray(gamesTable.id, ids))
      : window;
  const graceStart = now.getTime() - FINAL_GRACE_MINUTES * MINUTE;
  const live = current.filter(
    (game) =>
      game.status === "in_progress" ||
      (game.status === "final" &&
        (game.updatedAt?.getTime() ?? 0) >= graceStart),
  );
  if (live.length === 0) return { ...IDLE, failures };

  const weeks = await loadFantasyWeeks(live[0]!.seasonId);
  const schools = await loadExternalIdMap("espn");
  const touched = new Map<string, Set<string>>();
  let read = 0;
  await mapLimit(live, input.concurrency ?? 6, async (row) => {
    const game = {
      ...row,
      fantasyWeekId: weekFor(weeks, row.kickoffAt)?.id ?? null,
    };
    try {
      const box = await fetchBox(game.sourceGameId);
      const stored = await storeBoxScore({
        sportId: pool.sportId,
        game,
        box,
        schools,
      });
      read += 1;
      if (game.fantasyWeekId && stored.athleteIds.length > 0) {
        const set = touched.get(game.fantasyWeekId) ?? new Set<string>();
        for (const id of stored.athleteIds) set.add(id);
        touched.set(game.fantasyWeekId, set);
      }
    } catch (error) {
      failures.push({ sourceGameId: game.sourceGameId, error: message(error) });
    }
  });

  let athletes = 0;
  for (const [fantasyWeekId, set] of touched) {
    athletes += await recomputeWeekPoints(fantasyWeekId, [...set]);
  }
  return {
    status: "live",
    games: read,
    athletes,
    fantasyWeekIds: [...touched.keys()],
    failures,
  };
}

/** The database's reason when there is one, not Drizzle's whole query. */
function message(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? error.cause.message : error.message;
}

/**
 * Every athlete's points for a week in one preset, as athlete id → points.
 * This is the shared live file: one cached copy per week and preset serves
 * every matchup page, so game-day traffic doesn't reach Postgres per viewer.
 */
export async function getLivePoints(input: {
  fantasyWeekId: string;
  preset: string;
}): Promise<Record<string, number>> {
  const rows = await db
    .select({
      athleteId: athleteWeekPointsTable.athleteId,
      points: athleteWeekPointsTable.points,
    })
    .from(athleteWeekPointsTable)
    .where(
      and(
        eq(athleteWeekPointsTable.fantasyWeekId, input.fantasyWeekId),
        eq(athleteWeekPointsTable.preset, input.preset),
      ),
    );
  return Object.fromEntries(rows.map((row) => [row.athleteId, row.points]));
}
