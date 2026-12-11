export type WaiverClaim = {
  id: string;
  teamId: string;
  addAthleteId: string;
  dropAthleteId: string | null;
};

export type WaiverOutcome =
  | { claimId: string; won: true }
  | { claimId: string; won: false; reason: "taken" | "drop_gone" | "no_room" };

/**
 * A rolling-priority waiver run. The team at the top with a claim left gets
 * its next claim if it still works, and a team that wins drops to the bottom.
 * `claims` lists each team's claims in its own order of preference.
 */
export function resolveWaivers(input: {
  priority: readonly string[];
  claims: readonly WaiverClaim[];
  rosters: ReadonlyMap<string, readonly string[]>;
  /** Whether a team's roster would still fit its slots. */
  fits: (teamId: string, roster: readonly string[]) => boolean;
}): { outcomes: WaiverOutcome[]; priority: string[] } {
  const priority = [...input.priority];
  const queues = new Map<string, WaiverClaim[]>();
  for (const claim of input.claims) {
    queues.set(claim.teamId, [...(queues.get(claim.teamId) ?? []), claim]);
  }
  const rosters = new Map(
    [...input.rosters].map(([teamId, roster]) => [teamId, [...roster]]),
  );
  const taken = new Set([...rosters.values()].flat());
  const outcomes: WaiverOutcome[] = [];

  for (;;) {
    const teamId = priority.find((id) => (queues.get(id)?.length ?? 0) > 0);
    if (!teamId) break;
    const claim = queues.get(teamId)!.shift()!;
    const roster = rosters.get(teamId) ?? [];
    if (taken.has(claim.addAthleteId)) {
      outcomes.push({ claimId: claim.id, won: false, reason: "taken" });
      continue;
    }
    if (claim.dropAthleteId && !roster.includes(claim.dropAthleteId)) {
      outcomes.push({ claimId: claim.id, won: false, reason: "drop_gone" });
      continue;
    }
    const after = [
      ...roster.filter((id) => id !== claim.dropAthleteId),
      claim.addAthleteId,
    ];
    if (!input.fits(teamId, after)) {
      outcomes.push({ claimId: claim.id, won: false, reason: "no_room" });
      continue;
    }
    rosters.set(teamId, after);
    taken.add(claim.addAthleteId);
    if (claim.dropAthleteId) taken.delete(claim.dropAthleteId);
    outcomes.push({ claimId: claim.id, won: true });
    priority.splice(priority.indexOf(teamId), 1);
    priority.push(teamId);
  }
  return { outcomes, priority };
}
