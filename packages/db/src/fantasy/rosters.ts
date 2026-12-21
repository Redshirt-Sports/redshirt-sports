import {
  fetchEspnGroupMembers,
  fetchEspnRoster,
  type TeamRoster,
} from "@redshirt-sports/clients/scores";
import { fantasyPosition } from "@redshirt-sports/fantasy/roster";
import { and, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";

import { primaryDb as db } from "../client";
import { loadExternalIdMap } from "../ratings/jobs/membership";
import { athletesTable } from "../schema";
import { defenseExternalId, mapLimit } from "./identity";

export type RosterSyncResult = {
  teams: number;
  athletes: number;
  /** Athletes no longer listed by a team that synced; marked inactive. */
  inactivated: number;
  failures: { teamExternalId: string; error: string }[];
};

/** Upsert one team's roster and its defense. Roster data wins over box score data. */
export async function storeRoster(input: {
  sportId: string;
  roster: TeamRoster;
  schoolId: string | null;
  seenAt: Date;
}): Promise<number> {
  const { sportId, roster, schoolId, seenAt } = input;
  const team = roster.teamExternalId;
  const rows = [
    ...roster.athletes.map((athlete) => ({
      sportId,
      kind: "player",
      provider: "espn",
      externalId: athlete.externalId,
      name: athlete.name,
      firstName: athlete.firstName,
      lastName: athlete.lastName,
      position: athlete.position,
      fantasyPosition: fantasyPosition(athlete.position),
      jersey: athlete.jersey,
      classYear: athlete.classYear,
      teamExternalId: team,
      schoolId,
      status: athlete.status,
      rosterSeenAt: seenAt,
    })),
    {
      sportId,
      kind: "team_defense",
      provider: "espn",
      externalId: defenseExternalId(team),
      name: roster.teamName ?? `Team ${team}`,
      firstName: null,
      lastName: null,
      position: "DST",
      fantasyPosition: "DST",
      jersey: null,
      classYear: null,
      teamExternalId: team,
      schoolId,
      status: "active",
      rosterSeenAt: seenAt,
    },
  ];
  await db
    .insert(athletesTable)
    .values(rows)
    .onConflictDoUpdate({
      target: [athletesTable.provider, athletesTable.externalId],
      set: {
        name: sql`excluded.name`,
        firstName: sql`excluded.first_name`,
        lastName: sql`excluded.last_name`,
        position: sql`excluded.position`,
        fantasyPosition: sql`excluded.fantasy_position`,
        jersey: sql`excluded.jersey`,
        classYear: sql`excluded.class_year`,
        teamExternalId: sql`excluded.team_external_id`,
        schoolId: sql`excluded.school_id`,
        status: sql`excluded.status`,
        rosterSeenAt: sql`excluded.roster_seen_at`,
        updatedAt: sql`now()`,
      },
    });
  return rows.length;
}

/**
 * Mark players inactive whose team synced at `seenAt` without listing them:
 * they left the team, or a transfer's new team hasn't listed them yet.
 */
export async function inactivateUnlisted(
  teamExternalIds: readonly string[],
  seenAt: Date,
): Promise<number> {
  if (teamExternalIds.length === 0) return 0;
  const dropped = await db
    .update(athletesTable)
    .set({ status: "inactive", updatedAt: sql`now()` })
    .where(
      and(
        eq(athletesTable.provider, "espn"),
        eq(athletesTable.kind, "player"),
        inArray(athletesTable.teamExternalId, [...teamExternalIds]),
        or(
          isNull(athletesTable.rosterSeenAt),
          lt(athletesTable.rosterSeenAt, seenAt),
        ),
        ne(athletesTable.status, "inactive"),
      ),
    )
    .returning({ id: athletesTable.id });
  return dropped.length;
}

/**
 * Sync every team in the provider's group (FCS: ESPN group 81) for a season.
 * Membership comes from ESPN each run, so teams that change division drop out
 * on their own. A team whose roster fails keeps its athletes untouched.
 */
export async function syncRosters(input: {
  sportId: string;
  espnLeague: string;
  groupId: string;
  seasonYear: number;
  now?: Date;
  concurrency?: number;
}): Promise<RosterSyncResult> {
  const seenAt = input.now ?? new Date();
  const teams = await fetchEspnGroupMembers({
    espnLeague: input.espnLeague,
    groupId: input.groupId,
    seasonYear: input.seasonYear,
  });
  const schools = await loadExternalIdMap("espn");
  const failures: RosterSyncResult["failures"] = [];
  const synced: string[] = [];
  let athletes = 0;

  await mapLimit(teams, input.concurrency ?? 4, async (teamExternalId) => {
    try {
      const roster = await fetchEspnRoster(teamExternalId);
      // ESPN lists placeholder "TBA" playoff teams in the group, with no roster.
      if (roster.athletes.length === 0) return;
      const stored = await storeRoster({
        sportId: input.sportId,
        roster,
        schoolId: schools.get(teamExternalId) ?? null,
        seenAt,
      });
      athletes += stored;
      synced.push(teamExternalId);
    } catch (error) {
      failures.push({
        teamExternalId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });

  const inactivated = await inactivateUnlisted(synced, seenAt);

  return { teams: synced.length, athletes, inactivated, failures };
}
