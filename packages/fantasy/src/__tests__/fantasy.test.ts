import {
  emptyPlayerGameStats,
  parseEspnBoxScore,
} from "@redshirt-sports/clients/scores";
import { describe, expect, it } from "vitest";

import game from "../../../clients/src/scores/__tests__/fixtures/espn-fcs-2026-boxscore-idst-und.json";
import { autodraftPick, snakeOrder } from "../draft";
import {
  canFillSlot,
  DEFAULT_ROSTER_SLOTS,
  fantasyPosition,
  type LineupEntry,
  rosterSize,
  validateLineup,
} from "../roster";
import {
  SCORING_PRESETS,
  scoreDefenseGame,
  scorePlayerGame,
  scoringRulesSchema,
} from "../scoring";

const { standard, ppr } = SCORING_PRESETS;
const half = SCORING_PRESETS["half-ppr"];

describe("scoring", () => {
  it("every preset is valid league settings", () => {
    for (const rules of Object.values(SCORING_PRESETS)) {
      expect(scoringRulesSchema.parse(rules)).toEqual(rules);
    }
  });

  it("scores a quarterback line", () => {
    const stats = {
      ...emptyPlayerGameStats(),
      passYards: 300,
      passTouchdowns: 3,
      passInterceptions: 1,
      rushYards: 25,
      fumblesLost: 1,
    };
    // 12 + 12 - 2 + 2.5 - 2
    expect(scorePlayerGame(stats, standard)).toBe(22.5);
  });

  it("adds reception points by preset", () => {
    const stats = {
      ...emptyPlayerGameStats(),
      receptions: 8,
      receivingYards: 104,
      receivingTouchdowns: 1,
    };
    expect(scorePlayerGame(stats, standard)).toBe(16.4);
    expect(scorePlayerGame(stats, half)).toBe(20.4);
    expect(scorePlayerGame(stats, ppr)).toBe(24.4);
  });

  it("tiers field goals by distance and falls back when distance is unknown", () => {
    const stats = {
      ...emptyPlayerGameStats(),
      fieldGoalsMade: 4,
      fieldGoalAttempts: 5,
      fieldGoalDistances: [22, 45, 52],
      extraPointsMade: 2,
      extraPointAttempts: 3,
    };
    // 3 + 4 + 5 + one unknown (3) + 2 XP
    expect(scorePlayerGame(stats, standard)).toBe(17);
    expect(
      scorePlayerGame(stats, {
        ...standard,
        fieldGoalMissed: -1,
        extraPointMissed: -1,
      }),
    ).toBe(15);
  });

  it("scores a defense by points allowed tier", () => {
    const base = {
      teamExternalId: "1",
      sacks: 3,
      interceptions: 1,
      fumblesRecovered: 1,
      defensiveTouchdowns: 1,
      returnTouchdowns: 0,
      safeties: 0,
    };
    expect(scoreDefenseGame({ ...base, pointsAllowed: 0 }, standard)).toBe(23);
    expect(scoreDefenseGame({ ...base, pointsAllowed: 17 }, standard)).toBe(14);
    expect(scoreDefenseGame({ ...base, pointsAllowed: 45 }, standard)).toBe(9);
    expect(scoreDefenseGame({ ...base, pointsAllowed: null }, standard)).toBe(
      13,
    );
  });

  it("scores a real FCS box score end to end", () => {
    const box = parseEspnBoxScore(game, "401934096");
    const points = (name: string, rules = standard) => {
      const player = box.players.find((p) => p.name === name);
      if (!player) throw new Error(`${name} missing`);
      return scorePlayerGame(player.stats, rules);
    };
    // 24 yd (3) + 43 yd (4) + 5 XP
    expect(points("Kenten Laughman")).toBe(12);
    // 7 rec, 155 yds, 2 TD
    expect(points("Chedon James", ppr)).toBe(34.5);

    const north = box.defenses.find((d) => d.teamExternalId === "155");
    if (!north) throw new Error("North Dakota defense missing");
    // 2 sacks + 3 INT (6) + 38 allowed (-4)
    expect(scoreDefenseGame(north, standard)).toBe(4);
  });
});

describe("roster", () => {
  it("maps provider positions", () => {
    expect(fantasyPosition("QB")).toBe("QB");
    expect(fantasyPosition("fb")).toBe("RB");
    expect(fantasyPosition("PK")).toBe("K");
    expect(fantasyPosition("OL")).toBeNull();
    expect(fantasyPosition(null)).toBeNull();
  });

  it("fills FLEX from RB, WR and TE only", () => {
    expect(canFillSlot("FLEX", "TE")).toBe(true);
    expect(canFillSlot("FLEX", "QB")).toBe(false);
    expect(canFillSlot("BENCH", "K")).toBe(true);
    expect(rosterSize(DEFAULT_ROSTER_SLOTS)).toBe(15);
  });

  it("reports every lineup problem", () => {
    const lineup: LineupEntry[] = [
      { athleteId: "a", position: "QB", slot: "FLEX", locked: false },
      { athleteId: "b", position: "WR", slot: "TE", locked: false },
      { athleteId: "c", position: "K", slot: "K", locked: false },
      { athleteId: "d", position: "K", slot: "K", locked: false },
      { athleteId: "c", position: "K", slot: "BENCH", locked: false },
    ];
    const previous: LineupEntry[] = [
      { athleteId: "e", position: "RB", slot: "RB", locked: true },
    ];
    expect(validateLineup(lineup, DEFAULT_ROSTER_SLOTS, previous)).toEqual([
      { kind: "ineligible", athleteId: "a", slot: "FLEX" },
      { kind: "ineligible", athleteId: "b", slot: "TE" },
      { kind: "duplicate", athleteId: "c" },
      { kind: "overfilled", slot: "K", limit: 1, count: 2 },
      { kind: "locked", athleteId: "e" },
    ]);
  });

  it("accepts a valid lineup that keeps locked players in place", () => {
    const entry: LineupEntry = {
      athleteId: "e",
      position: "RB",
      slot: "RB",
      locked: true,
    };
    expect(validateLineup([entry], DEFAULT_ROSTER_SLOTS, [entry])).toEqual([]);
  });
});

describe("draft", () => {
  it("snakes the order each round", () => {
    const order = snakeOrder(4, 3).map((slot) => slot.teamIndex);
    expect(order).toEqual([0, 1, 2, 3, 3, 2, 1, 0, 0, 1, 2, 3]);
    expect(snakeOrder(12, 15)).toHaveLength(180);
    expect(snakeOrder(12, 15).at(-1)).toMatchObject({
      overall: 180,
      round: 15,
      pickInRound: 12,
      teamIndex: 11,
    });
  });

  it("rejects impossible drafts", () => {
    expect(() => snakeOrder(1, 15)).toThrow();
    expect(() => snakeOrder(10, 0)).toThrow();
  });

  it("autodrafts from the queue, then the rankings", () => {
    const taken = new Set(["q1", "r1"]);
    expect(autodraftPick(["q1", "q2"], ["r1", "r2"], taken)).toBe("q2");
    expect(autodraftPick(["q1"], ["r1", "r2"], taken)).toBe("r2");
    expect(
      autodraftPick([], ["r1", "r2", "r3"], taken, (id) => id !== "r2"),
    ).toBe("r3");
    expect(autodraftPick([], ["r1"], taken)).toBeNull();
  });
});
