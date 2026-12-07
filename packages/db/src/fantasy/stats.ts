import {
  type BoxScore,
  fetchEspnBoxScore,
} from "@redshirt-sports/clients/scores";
import { type ScorableLine, scoreWeek } from "@redshirt-sports/fantasy/scoring";
import { and, eq, inArray, notInArray, or, sql } from "drizzle-orm";

import { primaryDb as db } from "../client";
import { loadExternalIdMap } from "../ratings/jobs/membership";
import {
  athleteGameStatsTable,
  athletesTable,
  athleteWeekPointsTable,
  gamesTable,
} from "../schema";
import { defenseExternalId, mapLimit, poolTeams } from "./identity";
import { loadFantasyWeeks, syncFantasyWeeks, weekFor } from "./weeks";

/** Only the game columns ingest reads; whole-row selects ship every column added later. */
const statsGameColumns = {
  id: gamesTable.id,
  seasonId: gamesTable.seasonId,
  weekId: gamesTable.weekId,
  kickoffAt: gamesTable.kickoffAt,
  sourceGameId: gamesTable.sourceGameId,
  homeExternalId: gamesTable.homeExternalId,
  awayExternalId: gamesTable.awayExternalId,
  homeLevel: gamesTable.homeLevel,
  awayLevel: gamesTable.awayLevel,
  homeName: gamesTable.homeName,
  awayName: gamesTable.awayName,
};

export type StatsGame = {
  [K in keyof typeof statsGameColumns]: (typeof gamesTable.$inferSelect)[K];
} & {
  /** The fantasy week the game kicked off in; null when that week isn't played. */
  fantasyWeekId: string | null;
};

export type StoredBoxScore = {
  lines: number;
  /** Athletes whose lines changed or were removed: the ones to rescore. */
  athleteIds: string[];
};

/**
 * Store one game's box score for the pool's teams. Athletes the roster sync
 * hasn't seen are created from the box score, without a position, so they
 * show stats but can't be rostered until a roster lists them.
 */
export async function storeBoxScore(input: {
  sportId: string;
  game: StatsGame;
  box: BoxScore;
  schools: Map<string, string>;
}): Promise<StoredBoxScore> {
  const { sportId, game, box, schools } = input;
  const none: StoredBoxScore = { lines: 0, athleteIds: [] };
  const teams = poolTeams(game);
  if (teams.size === 0) return none;

  const players = box.players.filter((p) => teams.has(p.teamExternalId));
  const defenses = box.defenses.filter((d) => teams.has(d.teamExternalId));
  const teamName = (teamId: string) =>
    teamId === game.homeExternalId ? game.homeName : game.awayName;

  const athleteRows = [
    ...players.map((player) => ({
      sportId,
      kind: "player",
      provider: "espn",
      externalId: player.externalId,
      name: player.name,
      teamExternalId: player.teamExternalId,
      schoolId: schools.get(player.teamExternalId) ?? null,
    })),
    ...defenses.map((defense) => ({
      sportId,
      kind: "team_defense",
      provider: "espn",
      externalId: defenseExternalId(defense.teamExternalId),
      name: teamName(defense.teamExternalId),
      position: "DST",
      fantasyPosition: "DST",
      teamExternalId: defense.teamExternalId,
      schoolId: schools.get(defense.teamExternalId) ?? null,
    })),
  ];
  if (athleteRows.length === 0) return none;

  return db.transaction(async (tx) => {
    // Roster data wins: only athletes no roster has listed yet are created here,
    // and existing rows aren't rewritten every live poll.
    await tx
      .insert(athletesTable)
      .values(athleteRows)
      .onConflictDoNothing({
        target: [athletesTable.provider, athletesTable.externalId],
      });
    const athletes = await tx
      .select({ id: athletesTable.id, externalId: athletesTable.externalId })
      .from(athletesTable)
      .where(
        and(
          eq(athletesTable.provider, "espn"),
          inArray(
            athletesTable.externalId,
            athleteRows.map((row) => row.externalId),
          ),
        ),
      );
    const idOf = new Map(athletes.map((row) => [row.externalId, row.id]));

    const statRows = [
      ...players.map((player) => ({
        athleteId: idOf.get(player.externalId),
        stats: player.stats,
      })),
      ...defenses.map((defense) => ({
        athleteId: idOf.get(defenseExternalId(defense.teamExternalId)),
        stats: defense,
      })),
    ].flatMap((row) =>
      row.athleteId
        ? [
            {
              athleteId: row.athleteId,
              gameId: game.id,
              weekId: game.weekId,
              fantasyWeekId: game.fantasyWeekId,
              stats: row.stats,
            },
          ]
        : [],
    );

    // A correction can drop a player from the box score; drop the stale line.
    const removed = await tx
      .delete(athleteGameStatsTable)
      .where(
        and(
          eq(athleteGameStatsTable.gameId, game.id),
          notInArray(
            athleteGameStatsTable.athleteId,
            statRows.map((row) => row.athleteId),
          ),
        ),
      )
      .returning({ athleteId: athleteGameStatsTable.athleteId });
    // Unchanged lines aren't rewritten (or returned), so a live poll of a quiet
    // game writes nothing and rescores no one.
    const changed = await tx
      .insert(athleteGameStatsTable)
      .values(statRows)
      .onConflictDoUpdate({
        target: [athleteGameStatsTable.athleteId, athleteGameStatsTable.gameId],
        set: {
          stats: sql`excluded.stats`,
          weekId: sql`excluded.week_id`,
          fantasyWeekId: sql`excluded.fantasy_week_id`,
          updatedAt: sql`now()`,
        },
        setWhere: sql`(${athleteGameStatsTable.stats}, ${athleteGameStatsTable.weekId}, ${athleteGameStatsTable.fantasyWeekId}) is distinct from (excluded.stats, excluded.week_id, excluded.fantasy_week_id)`,
      })
      .returning({ athleteId: athleteGameStatsTable.athleteId });
    return {
      lines: statRows.length,
      athleteIds: [...removed, ...changed].map((row) => row.athleteId),
    };
  });
}

/**
 * Recompute every preset's points for one fantasy week from the stored lines.
 * Pass `athleteIds` to rescore only those athletes (what a live poll
 * changed); omit it to rebuild the whole week.
 */
export async function recomputeWeekPoints(
  fantasyWeekId: string,
  athleteIds?: readonly string[],
): Promise<number> {
  if (athleteIds?.length === 0) return 0;
  const scope = athleteIds ? [...new Set(athleteIds)] : null;
  const lines = await db
    .select({
      athleteId: athleteGameStatsTable.athleteId,
      kind: athletesTable.kind,
      stats: athleteGameStatsTable.stats,
    })
    .from(athleteGameStatsTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, athleteGameStatsTable.athleteId),
    )
    .where(
      and(
        eq(athleteGameStatsTable.fantasyWeekId, fantasyWeekId),
        scope ? inArray(athleteGameStatsTable.athleteId, scope) : undefined,
      ),
    );

  const byAthlete = new Map<string, ScorableLine[]>();
  for (const line of lines) {
    const list = byAthlete.get(line.athleteId) ?? [];
    list.push({ kind: line.kind, stats: line.stats } as ScorableLine);
    byAthlete.set(line.athleteId, list);
  }

  const rows = [...byAthlete].flatMap(([athleteId, athleteLines]) =>
    Object.entries(scoreWeek(athleteLines)).map(([preset, points]) => ({
      athleteId,
      fantasyWeekId,
      preset,
      points,
      games: athleteLines.length,
    })),
  );

  const scored = [...byAthlete.keys()];
  await db.transaction(async (tx) => {
    // Athletes in scope with no lines left (a corrected box score) lose their points.
    await tx
      .delete(athleteWeekPointsTable)
      .where(
        and(
          eq(athleteWeekPointsTable.fantasyWeekId, fantasyWeekId),
          scope ? inArray(athleteWeekPointsTable.athleteId, scope) : undefined,
          scored.length > 0
            ? notInArray(athleteWeekPointsTable.athleteId, scored)
            : undefined,
        ),
      );
    for (let start = 0; start < rows.length; start += 1000) {
      await tx
        .insert(athleteWeekPointsTable)
        .values(rows.slice(start, start + 1000))
        .onConflictDoUpdate({
          target: [
            athleteWeekPointsTable.athleteId,
            athleteWeekPointsTable.fantasyWeekId,
            athleteWeekPointsTable.preset,
          ],
          set: {
            points: sql`excluded.points`,
            games: sql`excluded.games`,
            updatedAt: sql`now()`,
          },
          setWhere: sql`${athleteWeekPointsTable.points} is distinct from excluded.points or ${athleteWeekPointsTable.games} is distinct from excluded.games`,
        });
    }
  });
  return byAthlete.size;
}

export type WeekStatsResult = {
  games: number;
  lines: number;
  /** Athletes rescored this run. */
  athletes: number;
  failures: { gameId: string; sourceGameId: string; error: string }[];
};

/**
 * Pull box scores for a week's started FCS games, then rescore the week.
 * Games come from `games` (the ratings sync fills it), so run that first.
 * One failed box score doesn't stop the rest; the next run retries it.
 */
export async function syncWeekStats(input: {
  sportId: string;
  weekId: string;
  fetchBoxScore?: (sourceGameId: string) => Promise<BoxScore>;
  concurrency?: number;
  /** Rescore the whole week, not just athletes whose lines changed (after a scoring change). */
  rescoreAll?: boolean;
}): Promise<WeekStatsResult> {
  const fetchBox = input.fetchBoxScore ?? ((id) => fetchEspnBoxScore(id));
  const games = await db
    .select(statsGameColumns)
    .from(gamesTable)
    .where(
      and(
        eq(gamesTable.weekId, input.weekId),
        eq(gamesTable.source, "espn"),
        inArray(gamesTable.status, ["in_progress", "final"]),
        or(eq(gamesTable.homeLevel, "FCS"), eq(gamesTable.awayLevel, "FCS")),
      ),
    );
  if (games.length === 0) {
    return { games: 0, lines: 0, athletes: 0, failures: [] };
  }
  const seasonId = games[0]!.seasonId;
  const existing = await loadFantasyWeeks(seasonId);
  const weeks =
    existing.length > 0 ? existing : await syncFantasyWeeks(seasonId);
  const schools = await loadExternalIdMap("espn");
  const failures: WeekStatsResult["failures"] = [];
  /** Fantasy week → athletes to rescore in it. */
  const touched = new Map<string, Set<string>>();
  let lines = 0;

  await mapLimit(games, input.concurrency ?? 4, async (row) => {
    const game = {
      ...row,
      fantasyWeekId: weekFor(weeks, row.kickoffAt)?.id ?? null,
    };
    try {
      const box = await fetchBox(game.sourceGameId);
      const stored = await storeBoxScore({
        sportId: input.sportId,
        game,
        box,
        schools,
      });
      lines += stored.lines;
      if (game.fantasyWeekId) {
        const set = touched.get(game.fantasyWeekId) ?? new Set<string>();
        for (const id of stored.athleteIds) set.add(id);
        touched.set(game.fantasyWeekId, set);
      }
    } catch (error) {
      failures.push({
        gameId: game.id,
        sourceGameId: game.sourceGameId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });

  let athletes = 0;
  for (const [fantasyWeekId, ids] of touched) {
    athletes += await recomputeWeekPoints(
      fantasyWeekId,
      input.rescoreAll ? undefined : [...ids],
    );
  }
  return { games: games.length - failures.length, lines, athletes, failures };
}
