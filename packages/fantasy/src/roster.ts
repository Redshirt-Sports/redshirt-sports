import { z } from "zod";

export const FANTASY_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DST"] as const;
export type FantasyPosition = (typeof FANTASY_POSITIONS)[number];

export const LINEUP_SLOTS = [
  "QB",
  "RB",
  "WR",
  "TE",
  "FLEX",
  "K",
  "DST",
  "BENCH",
] as const;
export type LineupSlot = (typeof LINEUP_SLOTS)[number];

/** Provider position abbreviations (ESPN's today) that can be rostered. */
const PROVIDER_POSITIONS: Record<string, FantasyPosition> = {
  QB: "QB",
  RB: "RB",
  FB: "RB",
  WR: "WR",
  TE: "TE",
  PK: "K",
  K: "K",
};

/** The fantasy position for a provider position, or null when it can't be rostered. */
export function fantasyPosition(
  providerPosition: string | null | undefined,
): FantasyPosition | null {
  return (
    PROVIDER_POSITIONS[providerPosition?.trim().toUpperCase() ?? ""] ?? null
  );
}

const SLOT_ELIGIBILITY: Record<LineupSlot, readonly FantasyPosition[]> = {
  QB: ["QB"],
  RB: ["RB"],
  WR: ["WR"],
  TE: ["TE"],
  FLEX: ["RB", "WR", "TE"],
  K: ["K"],
  DST: ["DST"],
  BENCH: FANTASY_POSITIONS,
};

export function canFillSlot(slot: LineupSlot, position: FantasyPosition) {
  return SLOT_ELIGIBILITY[slot].includes(position);
}

export const rosterSlotsSchema = z.object(
  Object.fromEntries(
    LINEUP_SLOTS.map((slot) => [slot, z.number().int().min(0).max(10)]),
  ) as Record<LineupSlot, z.ZodNumber>,
);
export type RosterSlots = z.infer<typeof rosterSlotsSchema>;

/** Yahoo's default shape: 9 starters and 6 bench spots. */
export const DEFAULT_ROSTER_SLOTS: RosterSlots = {
  QB: 1,
  RB: 2,
  WR: 2,
  TE: 1,
  FLEX: 1,
  K: 1,
  DST: 1,
  BENCH: 6,
};

export function rosterSize(slots: RosterSlots): number {
  return LINEUP_SLOTS.reduce((total, slot) => total + slots[slot], 0);
}

export type LineupEntry = {
  athleteId: string;
  position: FantasyPosition;
  slot: LineupSlot;
  /** True once the athlete's game has kicked off; locked players can't move. */
  locked: boolean;
};

export type LineupProblem =
  | { kind: "ineligible"; athleteId: string; slot: LineupSlot }
  | { kind: "overfilled"; slot: LineupSlot; limit: number; count: number }
  | { kind: "duplicate"; athleteId: string }
  | { kind: "locked"; athleteId: string };

/**
 * Check a proposed lineup against the league's slots. `previous` is the saved
 * lineup: a locked athlete must keep the slot it had.
 */
export function validateLineup(
  lineup: readonly LineupEntry[],
  slots: RosterSlots,
  previous: readonly LineupEntry[] = [],
): LineupProblem[] {
  const problems: LineupProblem[] = [];
  const seen = new Set<string>();
  const counts = new Map<LineupSlot, number>();

  for (const entry of lineup) {
    if (seen.has(entry.athleteId)) {
      problems.push({ kind: "duplicate", athleteId: entry.athleteId });
      continue;
    }
    seen.add(entry.athleteId);
    if (!canFillSlot(entry.slot, entry.position)) {
      problems.push({
        kind: "ineligible",
        athleteId: entry.athleteId,
        slot: entry.slot,
      });
    }
    counts.set(entry.slot, (counts.get(entry.slot) ?? 0) + 1);
  }

  for (const [slot, count] of counts) {
    if (count > slots[slot]) {
      problems.push({ kind: "overfilled", slot, limit: slots[slot], count });
    }
  }

  const proposed = new Map(
    lineup.map((entry) => [entry.athleteId, entry.slot]),
  );
  for (const before of previous) {
    if (before.locked && proposed.get(before.athleteId) !== before.slot) {
      problems.push({ kind: "locked", athleteId: before.athleteId });
    }
  }
  return problems;
}

/** Starter slots are tried before FLEX, and FLEX before the bench. */
const PLACEMENT_ORDER: readonly LineupSlot[] = [
  "QB",
  "RB",
  "WR",
  "TE",
  "K",
  "DST",
  "FLEX",
  "BENCH",
];

/**
 * Where a newly added athlete goes without moving anyone else: the first open
 * starter slot they can fill, then FLEX, then the bench. Null when there's no
 * room, so the team has to drop or move someone first.
 */
export function openSlotFor(
  slots: RosterSlots,
  occupied: readonly LineupSlot[],
  position: FantasyPosition,
): LineupSlot | null {
  const used = new Map<LineupSlot, number>();
  for (const slot of occupied) used.set(slot, (used.get(slot) ?? 0) + 1);
  return (
    PLACEMENT_ORDER.find(
      (slot) =>
        canFillSlot(slot, position) && (used.get(slot) ?? 0) < slots[slot],
    ) ?? null
  );
}
