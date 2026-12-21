import type {
  PlayerGameStats,
  TeamDefenseGameStats,
} from "@redshirt-sports/clients/scores";
import { z } from "zod";

/** Points for a made field goal of at least `minYards`. */
const fieldGoalTierSchema = z.object({
  minYards: z.number().int().min(0),
  points: z.number(),
});

/** Points when the defense allows at most `maxPoints`. */
const pointsAllowedTierSchema = z.object({
  maxPoints: z.number().int().min(0),
  points: z.number(),
});

/**
 * A league's scoring rules. Stored as jsonb on the league, so it's validated
 * here rather than trusted.
 */
export const scoringRulesSchema = z.object({
  passYard: z.number(),
  passTouchdown: z.number(),
  passInterception: z.number(),
  rushYard: z.number(),
  rushTouchdown: z.number(),
  reception: z.number(),
  receivingYard: z.number(),
  receivingTouchdown: z.number(),
  fumbleLost: z.number(),
  returnTouchdown: z.number(),
  /** Used for a made field goal whose distance the feed didn't report. */
  fieldGoalUnknownDistance: z.number(),
  fieldGoalTiers: z.array(fieldGoalTierSchema).min(1),
  fieldGoalMissed: z.number(),
  extraPoint: z.number(),
  extraPointMissed: z.number(),
  defense: z.object({
    sack: z.number(),
    interception: z.number(),
    fumbleRecovery: z.number(),
    touchdown: z.number(),
    safety: z.number(),
    pointsAllowedTiers: z.array(pointsAllowedTierSchema).min(1),
  }),
});

export type ScoringRules = z.infer<typeof scoringRulesSchema>;

const standard: ScoringRules = {
  passYard: 0.04,
  passTouchdown: 4,
  passInterception: -2,
  rushYard: 0.1,
  rushTouchdown: 6,
  reception: 0,
  receivingYard: 0.1,
  receivingTouchdown: 6,
  fumbleLost: -2,
  returnTouchdown: 6,
  fieldGoalUnknownDistance: 3,
  fieldGoalTiers: [
    { minYards: 0, points: 3 },
    { minYards: 40, points: 4 },
    { minYards: 50, points: 5 },
  ],
  fieldGoalMissed: 0,
  extraPoint: 1,
  extraPointMissed: 0,
  defense: {
    sack: 1,
    interception: 2,
    fumbleRecovery: 2,
    touchdown: 6,
    safety: 2,
    pointsAllowedTiers: [
      { maxPoints: 0, points: 10 },
      { maxPoints: 6, points: 7 },
      { maxPoints: 13, points: 4 },
      { maxPoints: 20, points: 1 },
      { maxPoints: 27, points: 0 },
      { maxPoints: 34, points: -1 },
      { maxPoints: Number.MAX_SAFE_INTEGER, points: -4 },
    ],
  },
};

export const SCORING_PRESETS = {
  standard,
  "half-ppr": { ...standard, reception: 0.5 },
  ppr: { ...standard, reception: 1 },
} as const satisfies Record<string, ScoringRules>;

export type ScoringPreset = keyof typeof SCORING_PRESETS;

/** Fantasy points are kept to two decimals, like the big sites show them. */
const round = (points: number) => Math.round(points * 100) / 100;

function fieldGoalPoints(yards: number, rules: ScoringRules): number {
  let points = rules.fieldGoalUnknownDistance;
  for (const tier of [...rules.fieldGoalTiers].sort(
    (a, b) => a.minYards - b.minYards,
  )) {
    if (yards >= tier.minYards) points = tier.points;
  }
  return points;
}

/** Fantasy points for one player's game. */
export function scorePlayerGame(
  stats: PlayerGameStats,
  rules: ScoringRules,
): number {
  const knownDistances = stats.fieldGoalDistances.slice(
    0,
    stats.fieldGoalsMade,
  );
  const unknownMade = stats.fieldGoalsMade - knownDistances.length;

  return round(
    stats.passYards * rules.passYard +
      stats.passTouchdowns * rules.passTouchdown +
      stats.passInterceptions * rules.passInterception +
      stats.rushYards * rules.rushYard +
      stats.rushTouchdowns * rules.rushTouchdown +
      stats.receptions * rules.reception +
      stats.receivingYards * rules.receivingYard +
      stats.receivingTouchdowns * rules.receivingTouchdown +
      stats.fumblesLost * rules.fumbleLost +
      (stats.kickReturnTouchdowns + stats.puntReturnTouchdowns) *
        rules.returnTouchdown +
      knownDistances.reduce(
        (sum, yards) => sum + fieldGoalPoints(yards, rules),
        0,
      ) +
      unknownMade * rules.fieldGoalUnknownDistance +
      (stats.fieldGoalAttempts - stats.fieldGoalsMade) * rules.fieldGoalMissed +
      stats.extraPointsMade * rules.extraPoint +
      (stats.extraPointAttempts - stats.extraPointsMade) *
        rules.extraPointMissed,
  );
}

function pointsAllowedPoints(
  allowed: number | null,
  rules: ScoringRules,
): number {
  if (allowed === null) return 0;
  const tier = [...rules.defense.pointsAllowedTiers]
    .sort((a, b) => a.maxPoints - b.maxPoints)
    .find((t) => allowed <= t.maxPoints);
  return tier?.points ?? 0;
}

/** Fantasy points for one team defense / special teams game. */
export function scoreDefenseGame(
  stats: TeamDefenseGameStats,
  rules: ScoringRules,
): number {
  const { defense } = rules;
  return round(
    stats.sacks * defense.sack +
      stats.interceptions * defense.interception +
      stats.fumblesRecovered * defense.fumbleRecovery +
      (stats.defensiveTouchdowns + stats.returnTouchdowns) * defense.touchdown +
      stats.safeties * defense.safety +
      pointsAllowedPoints(stats.pointsAllowed, rules),
  );
}

/** A stored stat line: a player's or a team defense's game. */
export type ScorableLine =
  | { kind: "player"; stats: PlayerGameStats }
  | { kind: "team_defense"; stats: TeamDefenseGameStats };

export function scoreLine(line: ScorableLine, rules: ScoringRules): number {
  return line.kind === "player"
    ? scorePlayerGame(line.stats, rules)
    : scoreDefenseGame(line.stats, rules);
}

/**
 * One athlete's week under every preset: points summed over the week's games
 * (FCS teams rarely play twice in a week, but it happens).
 */
export function scoreWeek(
  lines: readonly ScorableLine[],
): Record<ScoringPreset, number> {
  const totals = {} as Record<ScoringPreset, number>;
  for (const preset of Object.keys(SCORING_PRESETS) as ScoringPreset[]) {
    totals[preset] = round(
      lines.reduce(
        (sum, line) => sum + scoreLine(line, SCORING_PRESETS[preset]),
        0,
      ),
    );
  }
  return totals;
}
