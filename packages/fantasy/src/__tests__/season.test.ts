import { describe, expect, it } from "vitest";

import { easternClock, footballSeasonYear } from "../calendar";
import {
  autodraftPositions,
  draftRounds,
  pickFor,
  placeDrafted,
  snakeOrder,
} from "../draft";
import {
  firstPlayoffRound,
  nextPlayoffRound,
  playoffWinner,
} from "../playoffs";
import {
  DEFAULT_ROSTER_SLOTS,
  type FantasyPosition,
  openSlotFor,
} from "../roster";
import { resolveWaivers } from "../waivers";

const slots = DEFAULT_ROSTER_SLOTS;

describe("roster placement", () => {
  it("fills starters, then FLEX, then the bench", () => {
    expect(openSlotFor(slots, [], "RB")).toBe("RB");
    expect(openSlotFor(slots, ["RB", "RB"], "RB")).toBe("FLEX");
    expect(openSlotFor(slots, ["RB", "RB", "FLEX"], "RB")).toBe("BENCH");
    expect(openSlotFor(slots, ["QB"], "QB")).toBe("BENCH");
  });

  it("has no room when the only open slots don't fit", () => {
    const full = [...Array(6).fill("BENCH"), "QB", "RB", "RB", "WR", "WR"];
    expect(openSlotFor(slots, full, "TE")).toBe("TE");
    expect(openSlotFor(slots, [...full, "TE", "FLEX"], "RB")).toBeNull();
  });
});

describe("draft order", () => {
  it("drafts one round per roster spot", () => {
    expect(draftRounds(slots)).toBe(15);
  });

  it("matches the snake order pick for pick", () => {
    const order = snakeOrder(5, 3);
    for (const pick of order) {
      expect(pickFor(5, 3, pick.overall)).toEqual(pick);
    }
    expect(pickFor(5, 3, 16)).toBeNull();
    expect(pickFor(5, 3, 0)).toBeNull();
    expect(pickFor(5, 3, 1.5)).toBeNull();
  });

  it("places picks in the order they were made", () => {
    expect(placeDrafted(slots, ["RB", "RB", "RB", "K", "K"])).toEqual([
      "RB",
      "RB",
      "FLEX",
      "K",
      "BENCH",
    ]);
  });
});

describe("autodraft positions", () => {
  const sorted = (set: Set<FantasyPosition>) => [...set].sort();

  it("skips kickers and defenses early", () => {
    expect(sorted(autodraftPositions(slots, [], 15))).toEqual([
      "QB",
      "RB",
      "TE",
      "WR",
    ]);
  });

  it("takes one backup quarterback at most", () => {
    expect(autodraftPositions(slots, ["QB", "QB"], 10).has("QB")).toBe(false);
    expect(autodraftPositions(slots, ["QB"], 10).has("QB")).toBe(true);
  });

  it("takes a kicker and defense in the last rounds, never two", () => {
    const held: FantasyPosition[] = ["QB", "RB", "RB", "WR", "WR", "TE", "RB"];
    expect(autodraftPositions(slots, held, 4).has("K")).toBe(true);
    expect(autodraftPositions(slots, [...held, "K"], 3).has("K")).toBe(false);
  });

  it("fills empty starting slots when picks run short", () => {
    const held: FantasyPosition[] = [
      "QB",
      "RB",
      "RB",
      "RB",
      "WR",
      "WR",
      "RB",
      "RB",
      "RB",
      "RB",
      "RB",
    ];
    // TE, K and DST are still empty, with three picks left.
    expect(sorted(autodraftPositions(slots, held, 3))).toEqual([
      "DST",
      "K",
      "TE",
    ]);
  });
});

describe("waivers", () => {
  const rosters = new Map([
    ["a", ["a1"]],
    ["b", ["b1"]],
    ["c", ["c1"]],
  ]);
  const fits = (_team: string, roster: readonly string[]) => roster.length <= 2;

  it("gives a contested player to the top team, which drops to last", () => {
    const result = resolveWaivers({
      priority: ["b", "a", "c"],
      claims: [
        { id: "1", teamId: "a", addAthleteId: "x", dropAthleteId: null },
        { id: "2", teamId: "b", addAthleteId: "x", dropAthleteId: null },
        { id: "3", teamId: "b", addAthleteId: "y", dropAthleteId: null },
      ],
      rosters,
      fits: () => true,
    });
    expect(result.outcomes).toEqual([
      { claimId: "2", won: true },
      { claimId: "1", won: false, reason: "taken" },
      { claimId: "3", won: true },
    ]);
    expect(result.priority).toEqual(["a", "c", "b"]);
  });

  it("checks drops and roster room", () => {
    const result = resolveWaivers({
      priority: ["a", "b", "c"],
      claims: [
        { id: "1", teamId: "a", addAthleteId: "x", dropAthleteId: "zz" },
        { id: "2", teamId: "a", addAthleteId: "y", dropAthleteId: "a1" },
        { id: "3", teamId: "a", addAthleteId: "z", dropAthleteId: null },
        { id: "4", teamId: "a", addAthleteId: "w", dropAthleteId: null },
        { id: "5", teamId: "c", addAthleteId: "a1", dropAthleteId: null },
      ],
      rosters,
      fits,
    });
    expect(result.outcomes).toEqual([
      { claimId: "1", won: false, reason: "drop_gone" },
      { claimId: "2", won: true },
      { claimId: "5", won: true },
      { claimId: "3", won: true },
      { claimId: "4", won: false, reason: "no_room" },
    ]);
  });
});

describe("playoffs", () => {
  const standings = ["s1", "s2", "s3", "s4", "s5", "s6", "s7"];

  it("seeds four teams 1v4 and 2v3, then plays the final", () => {
    const round = firstPlayoffRound(4, standings);
    expect(round).toEqual([
      { home: "s1", away: "s4", homeSeed: 1, awaySeed: 4 },
      { home: "s2", away: "s3", homeSeed: 2, awaySeed: 3 },
    ]);
    const final = nextPlayoffRound([
      { ...round[0]!, homePoints: 90, awayPoints: 100 },
      { ...round[1]!, homePoints: 80, awayPoints: 80 },
    ]);
    expect(final).toEqual([
      { home: "s2", away: "s4", homeSeed: 2, awaySeed: 4 },
    ]);
    expect(
      nextPlayoffRound([{ ...final![0]!, homePoints: 1, awayPoints: 2 }]),
    ).toBeNull();
  });

  it("gives the top two of six a bye and reseeds", () => {
    const round = firstPlayoffRound(6, standings);
    expect(round.slice(0, 2).map((game) => game.away)).toEqual([null, null]);
    const next = nextPlayoffRound(
      round.map((game) => ({
        ...game,
        homePoints: 100,
        awayPoints: game.away === "s6" ? 120 : 0,
      })),
    );
    expect(next).toEqual([
      { home: "s1", away: "s6", homeSeed: 1, awaySeed: 6 },
      { home: "s2", away: "s4", homeSeed: 2, awaySeed: 4 },
    ]);
  });

  it("breaks a tie for the better seed, even on the road", () => {
    expect(
      playoffWinner({
        home: "low",
        away: "high",
        homeSeed: 4,
        awaySeed: 1,
        homePoints: 50,
        awayPoints: 50,
      }),
    ).toEqual({ teamId: "high", seed: 1 });
  });

  it("needs enough teams", () => {
    expect(() => firstPlayoffRound(6, ["a", "b"])).toThrow();
  });
});

describe("feed clocks", () => {
  it("reads the Eastern weekday and hour across daylight saving", () => {
    // 10:00Z is 6 a.m. EDT in September and 5 a.m. EST in November.
    expect(easternClock(new Date("2026-09-06T10:00:00Z"))).toEqual({
      weekday: "Sun",
      hour: 6,
    });
    expect(easternClock(new Date("2026-11-08T10:00:00Z"))).toEqual({
      weekday: "Sun",
      hour: 5,
    });
    // 03:00Z Sunday is still Saturday night in the East.
    expect(easternClock(new Date("2026-09-06T03:00:00Z")).weekday).toBe("Sat");
  });

  it("counts January as last fall's season", () => {
    expect(footballSeasonYear(new Date("2027-01-10T12:00:00Z"))).toBe(2026);
    expect(footballSeasonYear(new Date("2027-02-01T12:00:00Z"))).toBe(2027);
    expect(footballSeasonYear(new Date("2026-08-29T12:00:00Z"))).toBe(2026);
  });
});
