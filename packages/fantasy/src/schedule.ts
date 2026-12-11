export type ScheduledMatchup = {
  /** 1-based fantasy week. */
  week: number;
  /** 0-based team indexes. `away` is null for a bye. */
  home: number;
  away: number | null;
};

/**
 * A regular-season schedule by the circle method: every team plays every
 * other before any rematch, and home/away alternates. With an odd team count
 * one team has a bye each week.
 */
export function roundRobinSchedule(
  teamCount: number,
  weeks: number,
): ScheduledMatchup[] {
  if (!Number.isInteger(teamCount) || teamCount < 2) {
    throw new Error(`A schedule needs at least 2 teams, got ${teamCount}.`);
  }
  if (!Number.isInteger(weeks) || weeks < 1) {
    throw new Error(`A schedule needs at least 1 week, got ${weeks}.`);
  }
  const slots: (number | null)[] = Array.from(
    { length: teamCount },
    (_, index) => index,
  );
  if (teamCount % 2 === 1) slots.push(null);
  const size = slots.length;
  const rounds = size - 1;

  const matchups: ScheduledMatchup[] = [];
  for (let week = 1; week <= weeks; week += 1) {
    const round = (week - 1) % rounds;
    // Rotate every slot but the first.
    const order = [
      slots[0],
      ...Array.from(
        { length: size - 1 },
        (_, index) => slots[1 + ((index - round + rounds) % rounds)],
      ),
    ];
    for (let pair = 0; pair < size / 2; pair += 1) {
      let a = order[pair] ?? null;
      let b = order[size - 1 - pair] ?? null;
      // Alternate home and away week to week.
      if ((week + pair) % 2 === 0) [a, b] = [b, a];
      if (a === null && b === null) continue;
      if (a === null) matchups.push({ week, home: b as number, away: null });
      else matchups.push({ week, home: a, away: b });
    }
  }
  return matchups;
}

export type MatchupResult = {
  home: string;
  away: string | null;
  homePoints: number;
  awayPoints: number;
};

export type StandingRow = {
  teamId: string;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
};

/** Standings from final matchups: win percentage, then points scored, then fewest allowed. */
export function computeStandings(
  teamIds: readonly string[],
  results: readonly MatchupResult[],
): StandingRow[] {
  const rows = new Map<string, StandingRow>(
    teamIds.map((teamId) => [
      teamId,
      { teamId, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 },
    ]),
  );
  const round = (n: number) => Math.round(n * 100) / 100;
  for (const result of results) {
    const home = rows.get(result.home);
    if (!home) continue;
    home.pointsFor = round(home.pointsFor + result.homePoints);
    const away = result.away ? rows.get(result.away) : undefined;
    if (!away) continue;
    away.pointsFor = round(away.pointsFor + result.awayPoints);
    home.pointsAgainst = round(home.pointsAgainst + result.awayPoints);
    away.pointsAgainst = round(away.pointsAgainst + result.homePoints);
    if (result.homePoints > result.awayPoints) {
      home.wins += 1;
      away.losses += 1;
    } else if (result.homePoints < result.awayPoints) {
      home.losses += 1;
      away.wins += 1;
    } else {
      home.ties += 1;
      away.ties += 1;
    }
  }
  const pct = (row: StandingRow) => {
    const games = row.wins + row.losses + row.ties;
    return games === 0 ? 0 : (row.wins + row.ties / 2) / games;
  };
  return [...rows.values()].sort(
    (a, b) =>
      pct(b) - pct(a) ||
      b.pointsFor - a.pointsFor ||
      a.pointsAgainst - b.pointsAgainst ||
      a.teamId.localeCompare(b.teamId),
  );
}
