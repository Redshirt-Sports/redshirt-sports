import {
  type LeagueSettings,
  leagueSettingsSchema,
} from "@redshirt-sports/fantasy/league";
import type { LineupProblem } from "@redshirt-sports/fantasy/roster";
import { sql } from "drizzle-orm";

import type { primaryDb } from "../client";
import { schoolsTable } from "../schema";

export type FantasyErrorCode =
  | "not_found"
  | "forbidden"
  | "full"
  | "closed"
  | "already_member"
  | "too_few_teams"
  | "no_weeks"
  | "invalid_lineup"
  | "not_your_turn"
  | "unavailable"
  | "no_room"
  | "locked"
  | "on_waivers"
  | "invalid_trade";

/** A rule a user broke; the message is safe to show them. */
export class FantasyError extends Error {
  constructor(
    readonly code: FantasyErrorCode,
    message: string,
    readonly problems: LineupProblem[] = [],
  ) {
    super(message);
    this.name = "FantasyError";
  }
}

export type Db = typeof primaryDb;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Serializes work on one key; released at commit. */
export async function lock(tx: Tx, key: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`,
  );
}

/** Every league's roster moves, joins and lock take this one key. */
export const leagueLockKey = (leagueId: string) => `fantasy-league:${leagueId}`;

export function parseSettings(value: unknown): LeagueSettings {
  return leagueSettingsSchema.parse(value);
}

/**
 * A player's school logo as Sanity asset ids: the logo, and its dark-mode
 * version when the school has one. Only the ids leave the database, not the
 * stored image (about 70 bytes a row instead of 340). Needs `schoolsTable`
 * joined.
 */
export const schoolLogoColumns = {
  schoolLogo: sql<
    string | null
  >`coalesce(${schoolsTable.image}->'asset'->>'_ref', ${schoolsTable.image}->>'id')`,
  schoolLogoDark: sql<
    string | null
  >`coalesce(${schoolsTable.image}->'dark'->'asset'->>'_ref', ${schoolsTable.image}->'dark'->>'id')`,
};

export type SchoolLogo = {
  /** Sanity asset id of the school's logo. */
  schoolLogo: string | null;
  /** The logo for dark mode, when the school has one. */
  schoolLogoDark: string | null;
};
