import { buildFantasyWeeks } from "@redshirt-sports/fantasy/calendar";
import { and, asc, eq, isNotNull, or, sql } from "drizzle-orm";

import { primaryDb as db } from "../client";
import { fantasyWeeksTable, gamesTable } from "../schema";

export type FantasyWeekRow = {
  id: string;
  number: number;
  startsAt: Date;
  endsAt: Date;
  games: number;
  firstKickoffAt: Date | null;
};

const weekColumns = {
  id: fantasyWeeksTable.id,
  number: fantasyWeeksTable.number,
  startsAt: fantasyWeeksTable.startsAt,
  endsAt: fantasyWeeksTable.endsAt,
  games: fantasyWeeksTable.games,
  firstKickoffAt: fantasyWeeksTable.firstKickoffAt,
};

/**
 * Build a season's fantasy weeks from its FCS games. Safe to re-run as the
 * schedule fills in; a week's number is its position in the season.
 */
export async function syncFantasyWeeks(
  seasonId: string,
): Promise<FantasyWeekRow[]> {
  const kickoffs = await db
    .select({ kickoffAt: gamesTable.kickoffAt })
    .from(gamesTable)
    .where(
      and(
        eq(gamesTable.seasonId, seasonId),
        eq(gamesTable.source, "espn"),
        isNotNull(gamesTable.kickoffAt),
        sql`${gamesTable.status} not in ('postponed', 'cancelled')`,
        or(eq(gamesTable.homeLevel, "FCS"), eq(gamesTable.awayLevel, "FCS")),
      ),
    );
  const weeks = buildFantasyWeeks(
    kickoffs.flatMap((row) => (row.kickoffAt ? [row.kickoffAt] : [])),
  );
  if (weeks.length > 0) {
    await db
      .insert(fantasyWeeksTable)
      .values(
        weeks.map((week) => ({
          seasonId,
          number: week.number,
          startsAt: week.startsAt,
          endsAt: week.endsAt,
          games: week.games,
          firstKickoffAt: week.firstKickoff,
        })),
      )
      .onConflictDoUpdate({
        target: [fantasyWeeksTable.seasonId, fantasyWeeksTable.number],
        set: {
          startsAt: sql`excluded.starts_at`,
          endsAt: sql`excluded.ends_at`,
          games: sql`excluded.games`,
          firstKickoffAt: sql`excluded.first_kickoff_at`,
          updatedAt: sql`now()`,
        },
        setWhere: sql`(${fantasyWeeksTable.startsAt}, ${fantasyWeeksTable.games}, ${fantasyWeeksTable.firstKickoffAt}) is distinct from (excluded.starts_at, excluded.games, excluded.first_kickoff_at)`,
      });
  }
  // Weeks past the end are left in place; a league may already point at them.
  return loadFantasyWeeks(seasonId);
}

export async function loadFantasyWeeks(
  seasonId: string,
): Promise<FantasyWeekRow[]> {
  return db
    .select(weekColumns)
    .from(fantasyWeeksTable)
    .where(eq(fantasyWeeksTable.seasonId, seasonId))
    .orderBy(asc(fantasyWeeksTable.number));
}

/** The fantasy week holding an instant, or null between weeks or out of season. */
export function weekFor(
  weeks: readonly FantasyWeekRow[],
  instant: Date | null,
): FantasyWeekRow | null {
  if (!instant) return null;
  const time = instant.getTime();
  return (
    weeks.find(
      (week) => week.startsAt.getTime() <= time && time < week.endsAt.getTime(),
    ) ?? null
  );
}

/** The week in play now, else the next one to start; null after the season. */
export function currentOrNextWeek(
  weeks: readonly FantasyWeekRow[],
  now: Date,
): FantasyWeekRow | null {
  return (
    weekFor(weeks, now) ??
    weeks.find((week) => week.startsAt.getTime() > now.getTime()) ??
    null
  );
}
