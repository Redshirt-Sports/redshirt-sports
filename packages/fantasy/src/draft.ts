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
