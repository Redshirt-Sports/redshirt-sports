/**
 * Bowl projections: a season's bowls (set up from Sanity `bowl`
 * documents) and each writer's picks for them. Pure types and helpers, shared
 * by the admin editor, the public pages and the article embed.
 */

export type BowlProjectionKind = "projection" | "official";
export type BowlProjectionStatus = "draft" | "published";
export type BowlSide = "a" | "b";

/**
 * The College Football Playoff rounds a bowl can host. Which bowls host
 * which round rotates each year, so it's set per season.
 */
export const BOWL_PLAYOFF_ROUNDS = ["quarterfinal", "semifinal"] as const;
export type BowlPlayoffRound = (typeof BOWL_PLAYOFF_ROUNDS)[number];

export function isBowlPlayoffRound(value: unknown): value is BowlPlayoffRound {
  return BOWL_PLAYOFF_ROUNDS.includes(value as BowlPlayoffRound);
}

/** "CFP Quarterfinal". */
export function bowlPlayoffLabel(round: BowlPlayoffRound) {
  return round === "quarterfinal" ? "CFP Quarterfinal" : "CFP Semifinal";
}

/** A school as the bowl pages show it; `image` is a logo for `TeamMark`. */
export type BowlTeam = {
  schoolId: string;
  name: string | null;
  shortName: string | null;
  abbreviation: string | null;
  slug: string | null;
  image: unknown;
};

/** A bowl as played in one season, with that season's name and logo. */
export type BowlSeasonGame = {
  id: string;
  bowlSanityId: string;
  name: string;
  shortName: string;
  slug: string;
  logo: unknown;
  siteLabel: string | null;
  kickoffAt: Date | null;
  kickoffTimeTba: boolean;
  tieIns: string[];
  /** Set when the bowl hosts a playoff game this season. */
  playoffRound: BowlPlayoffRound | null;
};

export type BowlPick = {
  seasonGameId: string;
  side: BowlSide;
  team: BowlTeam;
  /** The team that declined this spot, when this one replaced it. */
  replaces: BowlTeam | null;
};

export type BowlMatchup = {
  game: BowlSeasonGame;
  a: BowlPick | null;
  b: BowlPick | null;
};

/**
 * Bowls in the order they're played: by kickoff, undated ones last, then by
 * name so the order never wobbles.
 */
export function compareBowlGames(
  a: Pick<BowlSeasonGame, "kickoffAt" | "name">,
  b: Pick<BowlSeasonGame, "kickoffAt" | "name">,
) {
  const at = a.kickoffAt?.getTime() ?? Number.POSITIVE_INFINITY;
  const bt = b.kickoffAt?.getTime() ?? Number.POSITIVE_INFINITY;
  if (at !== bt) return at < bt ? -1 : 1;
  return a.name.localeCompare(b.name);
}

/**
 * The bowls an edition covers. A writer's projection leaves out the playoff
 * bowls: the playoff bracket projects those. The official lineup has them all.
 */
export function bowlGamesForKind<
  Game extends Pick<BowlSeasonGame, "playoffRound">,
>(games: Game[], kind: BowlProjectionKind): Game[] {
  return kind === "projection"
    ? games.filter((game) => game.playoffRound === null)
    : games;
}

/** Every bowl of the season with whoever a projection put in it. */
export function buildBowlMatchups(
  games: BowlSeasonGame[],
  picks: BowlPick[],
): BowlMatchup[] {
  const bySide = new Map(
    picks.map((pick) => [`${pick.seasonGameId}:${pick.side}`, pick]),
  );
  return [...games].sort(compareBowlGames).map((game) => ({
    game,
    a: bySide.get(`${game.id}:a`) ?? null,
    b: bySide.get(`${game.id}:b`) ?? null,
  }));
}

/** "Kansas St" for a team, falling back through the names we may have. */
export function bowlTeamName(team: Pick<BowlTeam, "shortName" | "name">) {
  return team.shortName ?? team.name ?? "Team";
}

/**
 * Public paths. The season page shows the official lineup once published,
 * else the newest projections; each projection has its own page.
 */
export function bowlPaths(sport: string, year: number) {
  const season = `/college/${sport}/bowls/${year}`;
  return {
    landing: `/college/${sport}/bowls`,
    season,
    projection: (authorSlug: string, week: number) =>
      `${season}/projections/${authorSlug}/week-${week}`,
  };
}

/** "Week 14 projection" or "Official lineup". */
export function bowlProjectionName(projection: {
  kind: BowlProjectionKind;
  weekNumber: number | null;
}) {
  return projection.kind === "official"
    ? "Official lineup"
    : `Week ${projection.weekNumber} projection`;
}
