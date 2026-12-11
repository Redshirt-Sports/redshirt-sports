import {
  canFillSlot,
  type FantasyPosition,
  LINEUP_SLOTS,
  type LineupSlot,
  openSlotFor,
  type RosterSlots,
  rosterSize,
} from "./roster";

export type DraftSlot = {
  /** 1-based overall pick number. */
  overall: number;
  /** 1-based round. */
  round: number;
  /** 1-based pick within the round. */
  pickInRound: number;
  /** 0-based index into the league's draft order. */
  teamIndex: number;
};

/** Snake order: odd rounds go first to last, even rounds last to first. */
export function snakeOrder(teamCount: number, rounds: number): DraftSlot[] {
  if (!Number.isInteger(teamCount) || teamCount < 2) {
    throw new Error(`A draft needs at least 2 teams, got ${teamCount}.`);
  }
  if (!Number.isInteger(rounds) || rounds < 1) {
    throw new Error(`A draft needs at least 1 round, got ${rounds}.`);
  }
  const picks: DraftSlot[] = [];
  for (let round = 1; round <= rounds; round += 1) {
    for (let pick = 1; pick <= teamCount; pick += 1) {
      picks.push({
        overall: picks.length + 1,
        round,
        pickInRound: pick,
        teamIndex: round % 2 === 1 ? pick - 1 : teamCount - pick,
      });
    }
  }
  return picks;
}

/**
 * The autodraft choice: the first athlete in the team's own queue that's
 * still available, otherwise the best available in the default rankings.
 * Returns null when nothing is left.
 */
export function autodraftPick(
  queue: readonly string[],
  rankings: readonly string[],
  taken: ReadonlySet<string>,
  canRoster: (athleteId: string) => boolean = () => true,
): string | null {
  for (const athleteId of [...queue, ...rankings]) {
    if (!taken.has(athleteId) && canRoster(athleteId)) return athleteId;
  }
  return null;
}

/** Every team drafts a full roster: one round per roster spot. */
export function draftRounds(slots: RosterSlots): number {
  return rosterSize(slots);
}

/** The pick for an overall number, or null once the draft is over. */
export function pickFor(
  teamCount: number,
  rounds: number,
  overall: number,
): DraftSlot | null {
  if (!Number.isInteger(overall) || overall < 1) return null;
  if (overall > teamCount * rounds) return null;
  const round = Math.ceil(overall / teamCount);
  const pickInRound = overall - (round - 1) * teamCount;
  return {
    overall,
    round,
    pickInRound,
    teamIndex: round % 2 === 1 ? pickInRound - 1 : teamCount - pickInRound,
  };
}

/** Slots a team's drafted athletes fill, in the order they were picked. */
export function placeDrafted(
  slots: RosterSlots,
  positions: readonly FantasyPosition[],
): (LineupSlot | null)[] {
  const occupied: LineupSlot[] = [];
  return positions.map((position) => {
    const slot = openSlotFor(slots, occupied, position);
    if (slot) occupied.push(slot);
    return slot;
  });
}

/**
 * Positions autodraft will take for a team. Starters come first once the
 * picks left only just cover the empty starting slots; kickers and defenses
 * wait for the last rounds and never get a backup; one backup quarterback at
 * most.
 */
export function autodraftPositions(
  slots: RosterSlots,
  held: readonly FantasyPosition[],
  picksLeft: number,
): Set<FantasyPosition> {
  const occupied = placeDrafted(slots, held).flatMap((slot) =>
    slot ? [slot] : [],
  );
  const used = new Map<LineupSlot, number>();
  for (const slot of occupied) used.set(slot, (used.get(slot) ?? 0) + 1);
  const open = (slot: LineupSlot) => slots[slot] - (used.get(slot) ?? 0);
  const openStarters = LINEUP_SLOTS.filter(
    (slot) => slot !== "BENCH" && open(slot) > 0,
  );
  const startersLeft = openStarters.reduce((sum, slot) => sum + open(slot), 0);
  const fillsStarter = (position: FantasyPosition) =>
    openStarters.some((slot) => canFillSlot(slot, position));
  const count = (position: FantasyPosition) =>
    held.filter((p) => p === position).length;

  const allowed = new Set<FantasyPosition>();
  for (const position of ["QB", "RB", "WR", "TE", "K", "DST"] as const) {
    if (picksLeft <= startersLeft) {
      if (fillsStarter(position)) allowed.add(position);
      continue;
    }
    if (openSlotFor(slots, occupied, position) === null) continue;
    if (position === "K" || position === "DST") {
      const lateRounds = open("K") + open("DST") + 2;
      if (open(position) > 0 && picksLeft <= lateRounds) allowed.add(position);
      continue;
    }
    if (position === "QB" && count("QB") >= slots.QB + 1) continue;
    allowed.add(position);
  }
  return allowed;
}
