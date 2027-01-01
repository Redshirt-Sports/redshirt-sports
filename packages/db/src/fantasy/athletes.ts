import type { FantasyPosition } from "@redshirt-sports/fantasy/roster";
import {
  and,
  asc,
  eq,
  ilike,
  inArray,
  ne,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import {
  athletesTable,
  athleteWeekPointsTable,
  fantasyLeaguesTable,
  fantasyRosterEntriesTable,
  fantasyWaiverHoldsTable,
  fantasyWeeksTable,
  schoolsTable,
  seasonsTable,
} from "../schema";
import { type Db, type SchoolLogo, schoolLogoColumns, type Tx } from "./shared";

/**
 * The season whose points rank athletes for a league: the latest earlier
 * season with points, so a draft ranks by last year; the league's own season
 * when there's none.
 */
export async function rankingSeasonId(
  tx: Tx | Db,
  seasonId: string,
): Promise<string> {
  const [row] = await tx
    .select({ id: seasonsTable.id })
    .from(seasonsTable)
    .where(
      and(
        sql`${seasonsTable.sportId} = (select sport_id from ${seasonsTable} where id = ${seasonId})`,
        sql`${seasonsTable.year} < (select year from ${seasonsTable} where id = ${seasonId})`,
        sql`exists (
          select 1 from ${fantasyWeeksTable} fw
          join ${athleteWeekPointsTable} p on p.fantasy_week_id = fw.id
          where fw.season_id = ${seasonsTable.id}
        )`,
      ),
    )
    .orderBy(sql`${seasonsTable.year} desc`)
    .limit(1);
  return row?.id ?? seasonId;
}

export type AvailableAthlete = SchoolLogo & {
  athleteId: string;
  name: string;
  position: FantasyPosition;
  school: string | null;
  status: string;
  /** Points over the ranking season, in the league's scoring. */
  points: number;
  /** Set while a dropped athlete can only be claimed on waivers. */
  waiversClearAt: Date | null;
};

/**
 * Athletes no team in the league has, best first by points in `pointsSeasonId`.
 * Draft boards and the free-agent list both read this.
 */
export async function listAvailableAthletes(
  tx: Tx | Db,
  input: {
    leagueId: string;
    pointsSeasonId: string;
    preset: string;
    search?: string;
    positions?: readonly FantasyPosition[];
    limit: number;
  },
): Promise<AvailableAthlete[]> {
  const points = tx.$with("ranked_points").as(
    tx
      .select({
        athleteId: athleteWeekPointsTable.athleteId,
        total: sql<number>`sum(${athleteWeekPointsTable.points})`.as("total"),
      })
      .from(athleteWeekPointsTable)
      .innerJoin(
        fantasyWeeksTable,
        eq(fantasyWeeksTable.id, athleteWeekPointsTable.fantasyWeekId),
      )
      .where(
        and(
          eq(fantasyWeeksTable.seasonId, input.pointsSeasonId),
          eq(athleteWeekPointsTable.preset, input.preset),
        ),
      )
      .groupBy(athleteWeekPointsTable.athleteId),
  );

  const filters: (SQL | undefined)[] = [
    sql`${athletesTable.sportId} = (
      select s.sport_id from ${seasonsTable} s
      join ${fantasyLeaguesTable} l on l.season_id = s.id
      where l.id = ${input.leagueId}
    )`,
    sql`${athletesTable.fantasyPosition} is not null`,
    ne(athletesTable.status, "inactive"),
    notExists(
      tx
        .select({ one: sql`1` })
        .from(fantasyRosterEntriesTable)
        .where(
          and(
            eq(fantasyRosterEntriesTable.leagueId, input.leagueId),
            eq(fantasyRosterEntriesTable.athleteId, athletesTable.id),
          ),
        ),
    ),
  ];
  if (input.positions && input.positions.length > 0) {
    filters.push(inArray(athletesTable.fantasyPosition, [...input.positions]));
  }
  const search = input.search?.trim();
  if (search) {
    const term = `%${search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    filters.push(
      or(ilike(athletesTable.name, term), ilike(schoolsTable.shortName, term)),
    );
  }

  const rows = await tx
    .with(points)
    .select({
      athleteId: athletesTable.id,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
      school: schoolsTable.shortName,
      ...schoolLogoColumns,
      status: athletesTable.status,
      points: sql<number | null>`${points.total}`,
      waiversClearAt: fantasyWaiverHoldsTable.clearsAt,
    })
    .from(athletesTable)
    .leftJoin(schoolsTable, eq(schoolsTable.id, athletesTable.schoolId))
    .leftJoin(points, eq(points.athleteId, athletesTable.id))
    .leftJoin(
      fantasyWaiverHoldsTable,
      and(
        eq(fantasyWaiverHoldsTable.leagueId, input.leagueId),
        eq(fantasyWaiverHoldsTable.athleteId, athletesTable.id),
      ),
    )
    .where(and(...filters))
    .orderBy(sql`${points.total} desc nulls last`, asc(athletesTable.name))
    .limit(input.limit);

  return rows.map((row) => ({
    ...row,
    position: row.position as FantasyPosition,
    points: Math.round((row.points ?? 0) * 100) / 100,
  }));
}

/** An athlete a league can roster: the league's sport, a fantasy position, not inactive. */
export async function rosterableAthlete(
  tx: Tx | Db,
  leagueId: string,
  athleteId: string,
): Promise<{ id: string; name: string; position: FantasyPosition } | null> {
  const [athlete] = await tx
    .select({
      id: athletesTable.id,
      name: athletesTable.name,
      position: athletesTable.fantasyPosition,
    })
    .from(athletesTable)
    .where(
      and(
        eq(athletesTable.id, athleteId),
        ne(athletesTable.status, "inactive"),
        sql`${athletesTable.fantasyPosition} is not null`,
        sql`${athletesTable.sportId} = (
          select s.sport_id from ${seasonsTable} s
          join ${fantasyLeaguesTable} l on l.season_id = s.id
          where l.id = ${leagueId}
        )`,
      ),
    );
  return athlete
    ? { ...athlete, position: athlete.position as FantasyPosition }
    : null;
}
