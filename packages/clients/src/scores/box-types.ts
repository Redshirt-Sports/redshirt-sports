/**
 * Provider-neutral box score shapes. ESPN parses into these today; an NCAA
 * fallback or a licensed feed would parse into the same shapes, the way
 * `ScoreGame` works for scoreboards.
 */

/** One player's counting stats for one game. Missing categories are zero. */
export type PlayerGameStats = {
  passCompletions: number;
  passAttempts: number;
  passYards: number;
  passTouchdowns: number;
  passInterceptions: number;
  rushAttempts: number;
  rushYards: number;
  rushTouchdowns: number;
  receptions: number;
  receivingYards: number;
  receivingTouchdowns: number;
  fumbles: number;
  fumblesLost: number;
  kickReturnTouchdowns: number;
  puntReturnTouchdowns: number;
  fieldGoalsMade: number;
  fieldGoalAttempts: number;
  /** Distance of each made field goal, when the provider reports it. */
  fieldGoalDistances: number[];
  extraPointsMade: number;
  extraPointAttempts: number;
};

export type BoxScorePlayer = {
  /** The provider's athlete id. */
  externalId: string;
  name: string;
  /** The provider's team id. */
  teamExternalId: string;
  stats: PlayerGameStats;
};

/** A team's defense and special teams for one game. */
export type TeamDefenseGameStats = {
  teamExternalId: string;
  sacks: number;
  interceptions: number;
  fumblesRecovered: number;
  defensiveTouchdowns: number;
  returnTouchdowns: number;
  safeties: number;
  /** The opponent's final (or current) score; null when unknown. */
  pointsAllowed: number | null;
};

export type BoxScore = {
  source: "espn";
  sourceGameId: string;
  players: BoxScorePlayer[];
  defenses: TeamDefenseGameStats[];
};

export function emptyPlayerGameStats(): PlayerGameStats {
  return {
    passCompletions: 0,
    passAttempts: 0,
    passYards: 0,
    passTouchdowns: 0,
    passInterceptions: 0,
    rushAttempts: 0,
    rushYards: 0,
    rushTouchdowns: 0,
    receptions: 0,
    receivingYards: 0,
    receivingTouchdowns: 0,
    fumbles: 0,
    fumblesLost: 0,
    kickReturnTouchdowns: 0,
    puntReturnTouchdowns: 0,
    fieldGoalsMade: 0,
    fieldGoalAttempts: 0,
    fieldGoalDistances: [],
    extraPointsMade: 0,
    extraPointAttempts: 0,
  };
}

export type RosterAthlete = {
  externalId: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  /** Provider position abbreviation, e.g. "QB", "WR", "PK". */
  position: string | null;
  jersey: string | null;
  /** Class abbreviation, e.g. "FR", "SO". */
  classYear: string | null;
  /** "active" unless the provider lists the athlete as out, injured or suspended. */
  status: "active" | "out" | "suspended";
};

export type TeamRoster = {
  source: "espn";
  teamExternalId: string;
  /** e.g. "North Dakota Fighting Hawks"; null when the provider omits it. */
  teamName: string | null;
  athletes: RosterAthlete[];
};
