export type PlayoffGame = {
  home: string;
  /** Null when the home team has a bye. */
  away: string | null;
  homeSeed: number;
  awaySeed: number | null;
};

export type PlayedPlayoffGame = PlayoffGame & {
  homePoints: number;
  awayPoints: number;
};

/** Pair the best seed left with the worst, the second best with the second worst. */
function pairUp(teams: { teamId: string; seed: number }[]): PlayoffGame[] {
  const sorted = [...teams].sort((a, b) => a.seed - b.seed);
  const games: PlayoffGame[] = [];
  for (let i = 0; i < sorted.length / 2; i += 1) {
    const high = sorted[i]!;
    const low = sorted[sorted.length - 1 - i]!;
    games.push({
      home: high.teamId,
      away: low.teamId,
      homeSeed: high.seed,
      awaySeed: low.seed,
    });
  }
  return games;
}

/**
 * The first playoff round from the final standings, best first. Six teams:
 * the top two seeds have a bye while 3 plays 6 and 4 plays 5.
 */
export function firstPlayoffRound(
  playoffTeams: 4 | 6,
  standings: readonly string[],
): PlayoffGame[] {
  if (standings.length < playoffTeams) {
    throw new Error(
      `A ${playoffTeams}-team playoff needs ${playoffTeams} teams, got ${standings.length}.`,
    );
  }
  const seeded = standings
    .slice(0, playoffTeams)
    .map((teamId, index) => ({ teamId, seed: index + 1 }));
  if (playoffTeams === 4) return pairUp(seeded);
  return [
    ...seeded.slice(0, 2).map(({ teamId, seed }) => ({
      home: teamId,
      away: null,
      homeSeed: seed,
      awaySeed: null,
    })),
    ...pairUp(seeded.slice(2)),
  ];
}

/** Who advances: a bye, else more points, else the better seed. */
export function playoffWinner(game: PlayedPlayoffGame): {
  teamId: string;
  seed: number;
} {
  if (game.away === null || game.awaySeed === null) {
    return { teamId: game.home, seed: game.homeSeed };
  }
  const awayWins =
    game.awayPoints > game.homePoints ||
    (game.awayPoints === game.homePoints && game.awaySeed < game.homeSeed);
  return awayWins
    ? { teamId: game.away, seed: game.awaySeed }
    : { teamId: game.home, seed: game.homeSeed };
}

/** The next round, reseeded; null when the round played was the final. */
export function nextPlayoffRound(
  round: readonly PlayedPlayoffGame[],
): PlayoffGame[] | null {
  const winners = round.map(playoffWinner);
  return winners.length < 2 ? null : pairUp(winners);
}
