/**
 * pnpm fantasy <command> --season 2026 [--week 10 | --week post] [--rescore-all] [--allow-remote]
 *
 *   rosters  Sync every FCS team's ESPN roster into `athletes` (one request per team).
 *   stats    Pull box scores for the weeks' started FCS games and rescore them.
 *            Without --week: every week of the season. Games come from `games`,
 *            so run `pnpm ratings sync` for the weeks first.
 *   status   Athletes, stat lines and scored athletes per week.
 *
 * The FCS group and ESPN league come from the football/fcs rating pool.
 * Writes go to DATABASE_URL. Anything but a local database needs --allow-remote.
 */
import { assertLocalDatabaseUrl } from "../src/utils/local-database";
import { hasFlag, loadCliEnv, readFlag } from "./cli-env";

loadCliEnv();
if (!hasFlag("--allow-remote")) {
  assertLocalDatabaseUrl(process.env.DATABASE_URL);
}

const ratings = await import("../src/ratings");
const fantasy = await import("../src/fantasy");
const { primaryDb: db } = await import("../src/client");
const { sql } = await import("drizzle-orm");

const log = (line: string) => console.log(`• ${line}`);
const command = process.argv[2];
const season = Number(readFlag("--season"));
if (!Number.isInteger(season)) throw new Error("Pass --season YYYY.");

const pool = await ratings.getPool("football", "fcs");
const groupId = pool.source.levelGroups.FCS;
if (!groupId) throw new Error("The fcs pool has no FCS level group.");

async function weeks() {
  const calendar = await ratings.loadSeasonCalendar(pool.sportId, season);
  const flag = readFlag("--week");
  const picked = flag
    ? calendar.weeks.filter((week) =>
        flag === "post"
          ? week.seasonType === 3
          : week.seasonType === 2 && week.number === Number(flag),
      )
    : calendar.weeks;
  if (picked.length === 0) throw new Error(`No week ${flag} in ${season}.`);
  return picked;
}

switch (command) {
  case "rosters": {
    const started = performance.now();
    const result = await fantasy.syncRosters({
      sportId: pool.sportId,
      espnLeague: pool.source.espnLeague,
      groupId,
      seasonYear: season,
    });
    log(
      `${result.teams} teams, ${result.athletes} athletes, ${result.inactivated} marked inactive (${Math.round(performance.now() - started)} ms)`,
    );
    for (const failure of result.failures) {
      log(`team ${failure.teamExternalId} failed: ${failure.error}`);
    }
    break;
  }
  case "stats": {
    for (const week of await weeks()) {
      const started = performance.now();
      const result = await fantasy.syncWeekStats({
        sportId: pool.sportId,
        weekId: week.id,
        rescoreAll: hasFlag("--rescore-all"),
      });
      log(
        `${season} ${week.label}: ${result.games} games, ${result.lines} lines, ${result.athletes} athletes rescored (${Math.round(performance.now() - started)} ms)`,
      );
      for (const failure of result.failures) {
        log(`  game ${failure.sourceGameId} failed: ${failure.error}`);
      }
    }
    break;
  }
  case "weeks": {
    const calendar = await ratings.loadSeasonCalendar(pool.sportId, season);
    const built = await fantasy.syncFantasyWeeks(calendar.seasonId);
    for (const week of built) {
      log(
        `Week ${week.number}: ${week.startsAt.toISOString().slice(0, 10)}, ${week.games} games`,
      );
    }
    break;
  }
  case "status": {
    const calendar = await ratings.loadSeasonCalendar(pool.sportId, season);
    const rows = await db.execute<{
      number: number;
      lines: number;
      scored: number;
    }>(sql`
      select w.number,
        (select count(*)::int from athlete_game_stats s where s.fantasy_week_id = w.id) as lines,
        (select count(*)::int from athlete_week_points p where p.fantasy_week_id = w.id and p.preset = 'ppr') as scored
      from fantasy_weeks w
      where w.season_id = ${calendar.seasonId}
      order by w.number
    `);
    const [athletes] = await db.execute<{ total: number; rosterable: number }>(
      sql`select count(*)::int as total, count(fantasy_position)::int as rosterable from athletes where sport_id = ${pool.sportId} and status <> 'inactive'`,
    );
    log(
      `${athletes?.total ?? 0} active athletes, ${athletes?.rosterable ?? 0} rosterable`,
    );
    for (const row of rows) {
      log(
        `Fantasy week ${row.number}: ${row.lines} lines, ${row.scored} scored`,
      );
    }
    break;
  }
  default:
    throw new Error(
      `Unknown command "${command}". Use rosters, weeks, stats or status.`,
    );
}

process.exit(0);
