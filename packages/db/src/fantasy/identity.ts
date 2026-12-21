/** Pure helpers shared by roster sync and box score ingest. */

/** A team defense's athlete id: one rosterable DST per team. */
export function defenseExternalId(teamExternalId: string): string {
  return `team-${teamExternalId}`;
}

export type GameSides = {
  homeExternalId: string | null;
  awayExternalId: string | null;
  homeLevel: string | null;
  awayLevel: string | null;
};

/**
 * The provider team ids in a game whose stats belong in the player pool: the
 * FCS sides only, so an FBS opponent's players never become athletes.
 */
export function poolTeams(game: GameSides, level = "FCS"): Set<string> {
  const teams = new Set<string>();
  if (game.homeExternalId && game.homeLevel === level) {
    teams.add(game.homeExternalId);
  }
  if (game.awayExternalId && game.awayLevel === level) {
    teams.add(game.awayExternalId);
  }
  return teams;
}

/** Run `task` over `items`, at most `limit` at a time, keeping input order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index] as T);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, worker),
  );
  return results;
}
