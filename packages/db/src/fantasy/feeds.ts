import {
  easternClock,
  footballSeasonYear,
} from "@redshirt-sports/fantasy/calendar";
import { and, eq, gte, isNotNull, lt, or } from "drizzle-orm";

import { primaryDb as db } from "../client";
import {
  getPool,
  loadSeasonCalendar,
  type SeasonCalendar,
} from "../ratings/jobs/store";
import { loadTeamLevels, syncWeek } from "../ratings/jobs/sync";
import { gamesTable } from "../schema";
import { FINALIZE_DELAY_HOURS } from "./season";
import { syncWeekStats } from "./stats";
import { loadFantasyWeeks, syncFantasyWeeks } from "./weeks";

const HOUR = 3_600_000;

async function fcsCalendar(now: Date) {
  const pool = await getPool("football", "fcs");
  let calendar: SeasonCalendar;
  try {
    calendar = await loadSeasonCalendar(pool.sportId, footballSeasonYear(now));
  } catch {
    return null;
  }
  return { pool, calendar };
}

/** The hour (Eastern) the daily schedule sync runs. */
export const SCHEDULE_SYNC_HOUR = 4;

/**
 * Once a day, load the rest of the FCS regular season's schedule into `games`
 * and rebuild the fantasy weeks from it, so leagues can lock against next
 * week and live scoring knows every game's teams and levels. Unchanged games
 * aren't rewritten. Returns the number of weeks synced.
 */
export async function syncFantasySchedule(
  now: Date,
  options: { force?: boolean } = {},
): Promise<number> {
  if (!options.force && easternClock(now).hour !== SCHEDULE_SYNC_HOUR) {
    return 0;
  }
  const found = await fcsCalendar(now);
  if (!found) return 0;
  const { pool, calendar } = found;
  // From the week in play (or the first) to the end of the regular season.
  const remaining = calendar.weeks.filter(
    (week) => week.seasonType === 2 && week.endDate.getTime() > now.getTime(),
  );
  if (remaining.length === 0) return 0;
  const levels = await loadTeamLevels(pool, calendar.year);
  for (const week of remaining) {
    await syncWeek({
      pool,
      calendar,
      week,
      now,
      allowFallback: false,
      levels,
    });
  }
  await syncFantasyWeeks(calendar.seasonId);
  return remaining.length;
}

/** The hour (Eastern) of the Sunday and Tuesday stat-correction pulls. */
export const CORRECTIONS_HOUR = 6;

/**
 * Sunday and Tuesday mornings, re-read every box score of the fantasy weeks
 * still open to corrections (in play, or ended within FINALIZE_DELAY_HOURS)
 * and rescore what changed. Weeks are scored for good after that, so a
 * correction ESPN makes later doesn't move a final result. Returns the
 * number of games read.
 */
export async function pullStatCorrections(
  now: Date,
  options: { force?: boolean } = {},
): Promise<number> {
  const clock = easternClock(now);
  if (
    !options.force &&
    !(
      clock.hour === CORRECTIONS_HOUR &&
      (clock.weekday === "Sun" || clock.weekday === "Tue")
    )
  ) {
    return 0;
  }
  const found = await fcsCalendar(now);
  if (!found) return 0;
  const { pool, calendar } = found;
  const delay = FINALIZE_DELAY_HOURS * HOUR;
  const open = (await loadFantasyWeeks(calendar.seasonId)).filter(
    (week) =>
      week.startsAt.getTime() <= now.getTime() &&
      week.endsAt.getTime() + delay > now.getTime(),
  );
  const calendarWeekIds = new Set<string>();
  for (const week of open) {
    const rows = await db
      .selectDistinct({ weekId: gamesTable.weekId })
      .from(gamesTable)
      .where(
        and(
          eq(gamesTable.seasonId, calendar.seasonId),
          eq(gamesTable.source, "espn"),
          isNotNull(gamesTable.weekId),
          gte(gamesTable.kickoffAt, week.startsAt),
          lt(gamesTable.kickoffAt, week.endsAt),
          or(eq(gamesTable.homeLevel, "FCS"), eq(gamesTable.awayLevel, "FCS")),
        ),
      );
    for (const row of rows) if (row.weekId) calendarWeekIds.add(row.weekId);
  }
  let games = 0;
  for (const weekId of calendarWeekIds) {
    const result = await syncWeekStats({ sportId: pool.sportId, weekId });
    games += result.games;
  }
  return games;
}
