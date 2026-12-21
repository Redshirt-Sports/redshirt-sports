/**
 * Replay a finished season through live scoring on a virtual clock, against
 * the local database, and check the result.
 *
 * A league of bot managers drafts before the first replayed week, then the
 * clock walks forward a few minutes at a time. Each tick runs the same live
 * scoring pass the minute cron runs, fed a scoreboard and box scores rebuilt
 * from ESPN's final ones: games go live at kickoff, their stats grow through
 * the game, and they go final about 3½ hours in. Each virtual hour runs the
 * hourly cron's lineup, finalize, waiver and draft steps. At the end every
 * final matchup score is recomputed from the box scores alone and compared.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  type BoxScore,
  fetchEspnBoxScore,
  type ScoreGame,
} from "@redshirt-sports/clients/scores";
import {
  DEFAULT_LEAGUE_SETTINGS,
  type LeagueSettings,
} from "@redshirt-sports/fantasy/league";
import {
  type ScorableLine,
  type ScoringPreset,
  scoreWeek,
} from "@redshirt-sports/fantasy/scoring";
import { and, eq, gte, inArray, lt, ne, or, sql } from "drizzle-orm";

import { primaryDb as db } from "../src/client";
import {
  advanceDueDrafts,
  createLeague,
  defenseExternalId,
  type FantasyWeekRow,
  finalizeWeeks,
  joinLeague,
  loadFantasyWeeks,
  lockLeague,
  poolTeams,
  processWaivers,
  runLiveScoring,
  scheduleDraft,
  setAutodraft,
  snapshotLineups,
} from "../src/fantasy";
import { getPool } from "../src/ratings/jobs/store";
import {
  athleteGameStatsTable,
  athletesTable,
  athleteWeekPointsTable,
  fantasyLeaguesTable,
  fantasyLineupSlotsTable,
  fantasyMatchupsTable,
  fantasyNotificationsTable,
  fantasyTeamsTable,
  gamesTable,
  seasonsTable,
  usersTable,
} from "../src/schema";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** How long a replayed game is "in progress". */
const GAME_LENGTH = 3.5 * HOUR;
/** Live scoring reads a final box score for 20 minutes; a tick must be shorter. */
const MAX_STEP_MINUTES = 20;

export type ReplayOptions = {
  season: number;
  /** First and last fantasy week numbers to replay. */
  fromWeek?: number;
  toWeek?: number;
  teams?: number;
  stepMinutes?: number;
  /** Leave the bot league in place to look at in the app. */
  keep?: boolean;
  log?: (line: string) => void;
};

export type ReplayReport = {
  weeks: number;
  games: number;
  ticks: number;
  liveTicks: number;
  boxReads: number;
  matchupsChecked: number;
  mismatches: string[];
  notifications: number;
  leagueId: string;
};

type ReplayGame = {
  id: string;
  sourceGameId: string;
  kickoffAt: Date;
  homeExternalId: string | null;
  awayExternalId: string | null;
  homeLevel: string | null;
  awayLevel: string | null;
  homeName: string;
  awayName: string;
  homeScore: number | null;
  awayScore: number | null;
  overtime: boolean;
};

const CACHE_DIR = fileURLToPath(
  new URL("../.cache/espn-box/", import.meta.url),
);

/** ESPN's final box score, read once and kept on disk for later replays. */
async function finalBox(sourceGameId: string): Promise<BoxScore> {
  const file = `${CACHE_DIR}${sourceGameId}.json`;
  try {
    return JSON.parse(await readFile(file, "utf8")) as BoxScore;
  } catch {
    const box = await fetchEspnBoxScore(sourceGameId);
    await mkdir(CACHE_DIR, { recursive: true });
    await writeFile(file, JSON.stringify(box));
    return box;
  }
}

/** Every count in a stat line scaled to how far into the game we are. */
function partial<T extends object>(stats: T, fraction: number): T {
  return Object.fromEntries(
    Object.entries(stats).map(([key, value]) => [
      key,
      typeof value === "number" ? Math.floor(value * fraction) : value,
    ]),
  ) as T;
}

function progress(game: ReplayGame, now: Date): number {
  return (now.getTime() - game.kickoffAt.getTime()) / GAME_LENGTH;
}

function scoreboardAt(games: readonly ReplayGame[], now: Date): ScoreGame[] {
  return games.map((game) => {
    const done = progress(game, now);
    const status = done < 0 ? "scheduled" : done < 1 ? "in_progress" : "final";
    const score = (final: number | null) =>
      status === "scheduled" || final === null
        ? null
        : status === "final"
          ? final
          : Math.floor(final * done);
    return {
      source: "espn",
      sourceGameId: game.sourceGameId,
      seasonType: 2,
      weekNumber: null,
      kickoffAt: game.kickoffAt.toISOString(),
      neutralSite: false,
      overtime: status === "final" && game.overtime,
      status,
      home: {
        externalId: game.homeExternalId,
        name: game.homeName,
        shortName: game.homeName,
        score: score(game.homeScore),
      },
      away: {
        externalId: game.awayExternalId,
        name: game.awayName,
        shortName: game.awayName,
        score: score(game.awayScore),
      },
    };
  });
}

async function boxAt(game: ReplayGame, now: Date): Promise<BoxScore> {
  const box = await finalBox(game.sourceGameId);
  const done = Math.min(1, Math.max(0, progress(game, now)));
  if (done >= 1) return box;
  return {
    ...box,
    players: box.players.map((player) => ({
      ...player,
      stats: partial(player.stats, done),
    })),
    defenses: box.defenses.map((defense) => partial(defense, done)),
  };
}

/** Bot managers, created once and reused. */
async function botUsers(count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, (_, i) => `replay_bot_${i + 1}`);
  await db
    .insert(usersTable)
    .values(
      ids.map((id, i) => ({
        id,
        firstName: "Replay",
        lastName: `Bot ${i + 1}`,
      })),
    )
    .onConflictDoNothing();
  return ids;
}

async function setUpLeague(input: {
  seasonId: string;
  teams: number;
  draftAt: Date;
}): Promise<{ leagueId: string; preset: ScoringPreset }> {
  const bots = await botUsers(input.teams);
  const settings: LeagueSettings = {
    ...DEFAULT_LEAGUE_SETTINGS,
    teamCount: input.teams,
  };
  const { leagueId, inviteCode } = await createLeague({
    userId: bots[0]!,
    seasonId: input.seasonId,
    name: `Replay ${input.draftAt.toISOString().slice(0, 10)}`,
    teamName: "Bot 1",
    settings,
  });
  for (const [index, userId] of bots.slice(1).entries()) {
    await joinLeague({ userId, inviteCode, teamName: `Bot ${index + 2}` });
  }
  await lockLeague({ leagueId, userId: bots[0]!, now: input.draftAt });
  for (const userId of bots) {
    await setAutodraft({ leagueId, userId, on: true, now: input.draftAt });
  }
  await scheduleDraft({
    leagueId,
    userId: bots[0]!,
    startsAt: input.draftAt,
    now: input.draftAt,
  });
  await advanceDueDrafts(new Date(input.draftAt.getTime() + MINUTE));
  const [league] = await db
    .select({ status: fantasyLeaguesTable.status })
    .from(fantasyLeaguesTable)
    .where(eq(fantasyLeaguesTable.id, leagueId));
  if (league?.status !== "in_season") {
    throw new Error(
      `The bot draft didn't finish (league is ${league?.status}).`,
    );
  }
  return { leagueId, preset: settings.scoringPreset };
}

/** Clear what the replay rebuilds: statuses, scores, stat lines and points. */
async function resetWeeks(
  games: readonly ReplayGame[],
  weeks: readonly FantasyWeekRow[],
) {
  const weekIds = weeks.map((week) => week.id);
  await db.transaction(async (tx) => {
    await tx
      .update(gamesTable)
      .set({ status: "scheduled", homeScore: null, awayScore: null })
      .where(
        inArray(
          gamesTable.id,
          games.map((game) => game.id),
        ),
      );
    await tx
      .delete(athleteGameStatsTable)
      .where(inArray(athleteGameStatsTable.fantasyWeekId, weekIds));
    await tx
      .delete(athleteWeekPointsTable)
      .where(inArray(athleteWeekPointsTable.fantasyWeekId, weekIds));
  });
}

/** Each starter's points for a week, from ESPN's final box scores alone. */
async function expectedPoints(
  games: readonly ReplayGame[],
  week: FantasyWeekRow,
  preset: ScoringPreset,
): Promise<Map<string, number>> {
  const byExternalId = new Map<string, ScorableLine[]>();
  const add = (externalId: string, line: ScorableLine) => {
    const list = byExternalId.get(externalId) ?? [];
    list.push(line);
    byExternalId.set(externalId, list);
  };
  for (const game of games) {
    const time = game.kickoffAt.getTime();
    if (time < week.startsAt.getTime() || time >= week.endsAt.getTime()) {
      continue;
    }
    const teams = poolTeams(game);
    const box = await finalBox(game.sourceGameId);
    for (const player of box.players) {
      if (teams.has(player.teamExternalId)) {
        add(player.externalId, { kind: "player", stats: player.stats });
      }
    }
    for (const defense of box.defenses) {
      if (teams.has(defense.teamExternalId)) {
        add(defenseExternalId(defense.teamExternalId), {
          kind: "team_defense",
          stats: defense,
        });
      }
    }
  }
  const athletes = await db
    .select({ id: athletesTable.id, externalId: athletesTable.externalId })
    .from(athletesTable)
    .where(
      and(
        eq(athletesTable.provider, "espn"),
        inArray(athletesTable.externalId, [...byExternalId.keys()]),
      ),
    );
  return new Map(
    athletes.map((athlete) => [
      athlete.id,
      scoreWeek(byExternalId.get(athlete.externalId)!)[preset],
    ]),
  );
}

async function checkWeek(input: {
  leagueId: string;
  week: FantasyWeekRow;
  games: readonly ReplayGame[];
  preset: ScoringPreset;
}): Promise<{ checked: number; mismatches: string[] }> {
  const expected = await expectedPoints(input.games, input.week, input.preset);
  const starters = await db
    .select({
      teamId: fantasyLineupSlotsTable.teamId,
      athleteId: fantasyLineupSlotsTable.athleteId,
    })
    .from(fantasyLineupSlotsTable)
    .innerJoin(
      fantasyTeamsTable,
      eq(fantasyTeamsTable.id, fantasyLineupSlotsTable.teamId),
    )
    .where(
      and(
        eq(fantasyTeamsTable.leagueId, input.leagueId),
        eq(fantasyLineupSlotsTable.fantasyWeekId, input.week.id),
        ne(fantasyLineupSlotsTable.slot, "BENCH"),
      ),
    );
  const teamTotal = (teamId: string) =>
    Math.round(
      starters
        .filter((row) => row.teamId === teamId)
        .reduce((sum, row) => sum + (expected.get(row.athleteId) ?? 0), 0) *
        100,
    ) / 100;
  const matchups = await db
    .select({
      home: fantasyMatchupsTable.homeTeamId,
      away: fantasyMatchupsTable.awayTeamId,
      homePoints: fantasyMatchupsTable.homePoints,
      awayPoints: fantasyMatchupsTable.awayPoints,
      isFinal: fantasyMatchupsTable.isFinal,
    })
    .from(fantasyMatchupsTable)
    .where(
      and(
        eq(fantasyMatchupsTable.leagueId, input.leagueId),
        eq(fantasyMatchupsTable.fantasyWeekId, input.week.id),
      ),
    );
  const mismatches: string[] = [];
  for (const game of matchups) {
    if (!game.isFinal) {
      mismatches.push(`Week ${input.week.number}: a matchup never went final.`);
      continue;
    }
    const sides = [
      [game.home, game.homePoints],
      ...(game.away ? [[game.away, game.awayPoints] as const] : []),
    ] as const;
    for (const [teamId, stored] of sides) {
      const want = teamTotal(teamId);
      if (Math.abs((stored ?? 0) - want) > 0.011) {
        mismatches.push(
          `Week ${input.week.number}: team ${teamId} stored ${stored}, box scores say ${want}.`,
        );
      }
    }
  }
  return { checked: matchups.length, mismatches };
}

export async function replaySeason(
  options: ReplayOptions,
): Promise<ReplayReport> {
  const log = options.log ?? (() => {});
  const step = Math.min(options.stepMinutes ?? 10, MAX_STEP_MINUTES) * MINUTE;
  const pool = await getPool("football", "fcs");
  const [season] = await db
    .select({ id: seasonsTable.id })
    .from(seasonsTable)
    .where(
      and(
        eq(seasonsTable.sportId, pool.sportId),
        eq(seasonsTable.year, options.season),
      ),
    );
  if (!season) throw new Error(`No ${options.season} season.`);
  const allWeeks = await loadFantasyWeeks(season.id);
  const weeks = allWeeks.filter(
    (week) =>
      week.number >= (options.fromWeek ?? 1) &&
      week.number <= (options.toWeek ?? Number.POSITIVE_INFINITY),
  );
  if (weeks.length === 0) {
    throw new Error(
      `No fantasy weeks to replay. Run \`pnpm fantasy weeks --season ${options.season}\` first.`,
    );
  }
  const first = weeks[0]!;
  const last = weeks.at(-1)!;

  const rows = await db
    .select({
      id: gamesTable.id,
      sourceGameId: gamesTable.sourceGameId,
      kickoffAt: gamesTable.kickoffAt,
      homeExternalId: gamesTable.homeExternalId,
      awayExternalId: gamesTable.awayExternalId,
      homeLevel: gamesTable.homeLevel,
      awayLevel: gamesTable.awayLevel,
      homeName: gamesTable.homeName,
      awayName: gamesTable.awayName,
      homeScore: gamesTable.homeScore,
      awayScore: gamesTable.awayScore,
      overtime: gamesTable.overtime,
    })
    .from(gamesTable)
    .where(
      and(
        eq(gamesTable.seasonId, season.id),
        eq(gamesTable.source, "espn"),
        eq(gamesTable.status, "final"),
        gte(gamesTable.kickoffAt, first.startsAt),
        lt(gamesTable.kickoffAt, last.endsAt),
        or(eq(gamesTable.homeLevel, "FCS"), eq(gamesTable.awayLevel, "FCS")),
      ),
    );
  const games: ReplayGame[] = rows.flatMap((row) =>
    row.kickoffAt ? [{ ...row, kickoffAt: row.kickoffAt }] : [],
  );
  log(
    `Replaying fantasy weeks ${first.number}–${last.number}: ${games.length} final FCS games.`,
  );

  // Read every box score up front: a replay that dies on ESPN halfway through
  // would leave the season reset.
  let cached = 0;
  for (const game of games) {
    await finalBox(game.sourceGameId);
    cached += 1;
    if (cached % 50 === 0) log(`  ${cached}/${games.length} box scores ready`);
  }

  // Draft while this season's points still exist: autodraft ranks by them.
  const draftAt = new Date(first.startsAt.getTime() - 24 * HOUR);
  const { leagueId, preset } = await setUpLeague({
    seasonId: season.id,
    teams: options.teams ?? 10,
    draftAt,
  });
  log(`Bot league ${leagueId} drafted at ${draftAt.toISOString()}.`);

  await resetWeeks(games, weeks);
  try {
    return await replayClock({
      games,
      weeks,
      step,
      pool,
      leagueId,
      preset,
      keep: options.keep ?? false,
      log,
    });
  } catch (error) {
    // Put the games back as they ended, so a failed replay doesn't leave the
    // season looking unplayed. Stats need `pnpm fantasy stats` to rebuild.
    await restoreGames(games);
    if (!options.keep) {
      await db
        .delete(fantasyLeaguesTable)
        .where(eq(fantasyLeaguesTable.id, leagueId));
    }
    log(
      `Replay failed; games restored. Rebuild stats with \`pnpm fantasy stats --season ${options.season}\`.`,
    );
    throw error;
  }
}

async function restoreGames(games: readonly ReplayGame[]) {
  await db.transaction(async (tx) => {
    for (const game of games) {
      await tx
        .update(gamesTable)
        .set({
          status: "final",
          homeScore: game.homeScore,
          awayScore: game.awayScore,
          overtime: game.overtime,
        })
        .where(eq(gamesTable.id, game.id));
    }
  });
}

async function replayClock(input: {
  games: ReplayGame[];
  weeks: FantasyWeekRow[];
  step: number;
  pool: Awaited<ReturnType<typeof getPool>>;
  leagueId: string;
  preset: ScoringPreset;
  keep: boolean;
  log: (line: string) => void;
}): Promise<ReplayReport> {
  const { games, weeks, step, pool, leagueId, preset, log } = input;
  const first = weeks[0]!;
  const last = weeks.at(-1)!;

  const stop = new Date(last.endsAt.getTime() + 31 * HOUR);
  let ticks = 0;
  let liveTicks = 0;
  let boxReads = 0;
  let lastHour = -1;
  const byId = new Map(games.map((game) => [game.sourceGameId, game]));
  for (
    let time = first.startsAt.getTime();
    time <= stop.getTime();
    time += step
  ) {
    const now = new Date(time);
    ticks += 1;
    const result = await runLiveScoring({
      now,
      pool,
      fetchScoreboard: async () => scoreboardAt(games, now),
      fetchBoxScore: async (id) => boxAt(byId.get(id)!, now),
    });
    if (result.failures.length > 0) {
      throw new Error(
        `Live scoring failed at ${now.toISOString()}: ${JSON.stringify(result.failures)}`,
      );
    }
    if (result.status === "live") liveTicks += 1;
    boxReads += result.games;

    const hour = Math.floor(time / HOUR);
    if (hour !== lastHour) {
      lastHour = hour;
      await snapshotLineups(now);
      const finalized = await finalizeWeeks(now);
      await processWaivers(now);
      await advanceDueDrafts(now);
      if (finalized > 0) log(`  ${now.toISOString()}: scored a week`);
    }
  }

  let matchupsChecked = 0;
  const mismatches: string[] = [];
  for (const week of weeks) {
    const result = await checkWeek({ leagueId, week, games, preset });
    matchupsChecked += result.checked;
    mismatches.push(...result.mismatches);
  }
  const [notices] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(fantasyNotificationsTable)
    .where(eq(fantasyNotificationsTable.leagueId, leagueId));

  if (!input.keep) {
    await db
      .delete(fantasyLeaguesTable)
      .where(eq(fantasyLeaguesTable.id, leagueId));
  }
  return {
    weeks: weeks.length,
    games: games.length,
    ticks,
    liveTicks,
    boxReads,
    matchupsChecked,
    mismatches,
    notifications: notices?.count ?? 0,
    leagueId,
  };
}
