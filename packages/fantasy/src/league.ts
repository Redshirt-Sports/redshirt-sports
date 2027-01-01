import { z } from "zod";

import { DEFAULT_ROSTER_SLOTS, rosterSlotsSchema } from "./roster";
import { SCORING_PRESETS, type ScoringPreset } from "./scoring";

const presets = Object.keys(SCORING_PRESETS) as [
  ScoringPreset,
  ...ScoringPreset[],
];

/** A league's settings, stored as jsonb and checked here on every read and write. */
export const leagueSettingsSchema = z
  .object({
    teamCount: z.number().int().min(4).max(14),
    scoringPreset: z.enum(presets),
    rosterSlots: rosterSlotsSchema,
    /** Teams that make the playoffs; 0 means the regular season decides it. */
    playoffTeams: z.union([z.literal(0), z.literal(4), z.literal(6)]),
    /** Seconds per pick in a live draft. */
    pickSeconds: z.number().int().min(30).max(300),
  })
  .refine((settings) => settings.playoffTeams <= settings.teamCount, {
    message: "More playoff teams than teams in the league.",
    path: ["playoffTeams"],
  });

export type LeagueSettings = z.infer<typeof leagueSettingsSchema>;

export const DEFAULT_LEAGUE_SETTINGS: LeagueSettings = {
  teamCount: 10,
  scoringPreset: "half-ppr",
  rosterSlots: DEFAULT_ROSTER_SLOTS,
  playoffTeams: 4,
  pickSeconds: 90,
};

/** Fantasy playoff weeks: one round per halving, plus a bye round for 6 teams. */
export function playoffWeeks(playoffTeams: LeagueSettings["playoffTeams"]) {
  return playoffTeams === 0 ? 0 : playoffTeams === 4 ? 2 : 3;
}

// No 0/O or 1/I/L, so a code read aloud or typed from a text is unambiguous.
const INVITE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export function createInviteCode(
  length = 8,
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (bytes) =>
    crypto.getRandomValues(bytes),
): string {
  const bytes = random(new Uint8Array(length));
  return Array.from(
    bytes,
    (byte) => INVITE_ALPHABET[byte % INVITE_ALPHABET.length],
  ).join("");
}

/** Normalize what someone typed: case, spaces and dashes don't matter. */
export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "");
}

export const leagueNameSchema = z
  .string()
  .trim()
  .min(3, "League names need at least 3 characters.")
  .max(60, "League names can be at most 60 characters.");

export const teamNameSchema = z
  .string()
  .trim()
  .min(2, "Team names need at least 2 characters.")
  .max(40, "Team names can be at most 40 characters.");
