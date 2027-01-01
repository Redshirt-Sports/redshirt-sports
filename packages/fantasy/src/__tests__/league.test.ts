import { describe, expect, it } from "vitest";

import {
  buildFantasyWeeks,
  easternMidnight,
  fantasyWeekStart,
} from "../calendar";
import {
  createInviteCode,
  DEFAULT_LEAGUE_SETTINGS,
  leagueSettingsSchema,
  normalizeInviteCode,
  playoffWeeks,
} from "../league";
import { computeStandings, roundRobinSchedule } from "../schedule";

describe("fantasy weeks", () => {
  it("runs Tuesday to Monday, Eastern", () => {
    // Thursday 7 pm ET and the following Monday 8 pm ET share a week.
    expect(fantasyWeekStart(new Date("2026-09-03T23:00:00Z"))).toBe(
      "2026-09-01",
    );
    expect(fantasyWeekStart(new Date("2026-09-08T00:00:00Z"))).toBe(
      "2026-09-01",
    );
    // Tuesday early morning ET is a new week.
    expect(fantasyWeekStart(new Date("2026-09-08T05:00:00Z"))).toBe(
      "2026-09-08",
    );
  });

  it("finds Eastern midnight on both sides of the DST change", () => {
    expect(easternMidnight("2026-09-01").toISOString()).toBe(
      "2026-09-01T04:00:00.000Z",
    );
    expect(easternMidnight("2026-11-10").toISOString()).toBe(
      "2026-11-10T05:00:00.000Z",
    );
  });

  it("splits ESPN's two-weekend Week 1 and drops thin weeks", () => {
    const week0 = Array.from(
      { length: 40 },
      () => new Date("2026-08-29T17:00:00Z"),
    );
    const week1 = Array.from(
      { length: 90 },
      () => new Date("2026-09-05T17:00:00Z"),
    );
    const playoff = Array.from(
      { length: 8 },
      () => new Date("2026-11-28T18:00:00Z"),
    );
    const weeks = buildFantasyWeeks([...week1, ...playoff, ...week0]);
    expect(weeks.map((w) => [w.number, w.startsOn, w.endsOn, w.games])).toEqual(
      [
        [1, "2026-08-25", "2026-08-31", 40],
        [2, "2026-09-01", "2026-09-07", 90],
      ],
    );
  });
});

describe("league settings", () => {
  it("accepts the defaults and rejects too many playoff teams", () => {
    expect(leagueSettingsSchema.parse(DEFAULT_LEAGUE_SETTINGS)).toEqual(
      DEFAULT_LEAGUE_SETTINGS,
    );
    expect(
      leagueSettingsSchema.safeParse({
        ...DEFAULT_LEAGUE_SETTINGS,
        teamCount: 4,
        playoffTeams: 6,
      }).success,
    ).toBe(false);
    expect(playoffWeeks(6)).toBe(3);
    expect(playoffWeeks(0)).toBe(0);
  });

  it("makes unambiguous invite codes and forgives typing", () => {
    const code = createInviteCode();
    expect(code).toMatch(/^[2-9A-HJKMNP-Z]{8}$/);
    expect(normalizeInviteCode(" abcd-efgh ")).toBe("ABCDEFGH");
  });
});

describe("schedule", () => {
  it("has every pair meet once before any rematch", () => {
    for (const teams of [4, 8, 10, 12, 14]) {
      const rounds = teams - 1;
      const schedule = roundRobinSchedule(teams, rounds);
      const pairs = new Set(
        schedule.map((m) => [m.home, m.away].sort().join("-")),
      );
      expect(pairs.size).toBe((teams * rounds) / 2);
      for (let week = 1; week <= rounds; week += 1) {
        const playing = schedule
          .filter((m) => m.week === week)
          .flatMap((m) => [m.home, m.away]);
        expect(new Set(playing).size).toBe(teams);
      }
    }
  });

  it("gives one team a bye each week when the count is odd", () => {
    const schedule = roundRobinSchedule(5, 5);
    const byes = schedule.filter((m) => m.away === null).map((m) => m.home);
    expect(byes.sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("repeats the rotation after a full cycle", () => {
    const schedule = roundRobinSchedule(4, 6);
    expect(schedule.filter((m) => m.week === 6)).toHaveLength(2);
  });

  it("ranks by record, then points for", () => {
    const standings = computeStandings(
      ["a", "b", "c", "d"],
      [
        { home: "a", away: "b", homePoints: 100, awayPoints: 90 },
        { home: "c", away: "d", homePoints: 80, awayPoints: 80 },
        { home: "a", away: "c", homePoints: 70, awayPoints: 75.5 },
        { home: "b", away: "d", homePoints: 120, awayPoints: 60 },
      ],
    );
    expect(standings.map((row) => row.teamId)).toEqual(["c", "b", "a", "d"]);
    expect(standings[0]).toMatchObject({ wins: 1, losses: 0, ties: 1 });
  });
});
