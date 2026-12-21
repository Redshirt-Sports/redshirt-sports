import { describe, expect, it } from "vitest";

import { espnSummaryUrl, parseEspnBoxScore } from "../espn-boxscore";
import { espnRosterUrl, parseEspnRoster } from "../espn-roster";
import game from "./fixtures/espn-fcs-2026-boxscore-idst-und.json";
import roster from "./fixtures/espn-fcs-2026-roster-und.json";

const IDAHO_STATE = "304";
const NORTH_DAKOTA = "155";

describe("ESPN box score", () => {
  const box = parseEspnBoxScore(game, "401934096");
  const player = (name: string) => {
    const found = box.players.find((p) => p.name === name);
    if (!found) throw new Error(`${name} missing from box score`);
    return found;
  };

  it("builds the summary URL", () => {
    expect(espnSummaryUrl("401934096")).toBe(
      "https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event=401934096",
    );
  });

  it("reads passing, rushing and receiving lines by stat key", () => {
    expect(box.sourceGameId).toBe("401934096");
    expect(player("Davis Harsin").stats).toMatchObject({
      passCompletions: 28,
      passAttempts: 53,
      passYards: 353,
      passTouchdowns: 4,
      passInterceptions: 3,
    });
    expect(player("Chedon James").stats).toMatchObject({
      receptions: 7,
      receivingYards: 155,
      receivingTouchdowns: 2,
    });
    expect(player("Charles Langama").teamExternalId).toBe(NORTH_DAKOTA);
    expect(player("Charles Langama").stats.rushTouchdowns).toBeGreaterThan(0);
  });

  it("merges one athlete's categories into a single line", () => {
    const ids = box.players.map((p) => `${p.teamExternalId}:${p.externalId}`);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("attaches field goal distances from the scoring plays", () => {
    expect(player("Kenten Laughman").stats).toMatchObject({
      fieldGoalsMade: 2,
      fieldGoalAttempts: 2,
      fieldGoalDistances: [24, 43],
      extraPointsMade: 5,
    });
    expect(player("Mason Lindberg").stats.fieldGoalDistances).toEqual([30]);
  });

  it("credits takeaways and points allowed to the right defense", () => {
    const defense = (teamId: string) =>
      box.defenses.find((d) => d.teamExternalId === teamId);
    expect(defense(NORTH_DAKOTA)).toEqual({
      teamExternalId: NORTH_DAKOTA,
      sacks: 2,
      interceptions: 3,
      fumblesRecovered: 0,
      defensiveTouchdowns: 0,
      returnTouchdowns: 0,
      safeties: 0,
      pointsAllowed: 38,
    });
    expect(defense(IDAHO_STATE)).toMatchObject({
      interceptions: 0,
      fumblesRecovered: 1,
      pointsAllowed: 41,
    });
  });

  it("classifies return touchdowns and safeties from scoring plays", () => {
    const payload = {
      header: {
        id: "1",
        competitions: [
          {
            competitors: [
              { score: "21", team: { id: "1" } },
              { score: "0", team: { id: "2" } },
            ],
          },
        ],
      },
      scoringPlays: [
        {
          type: { abbreviation: "TD" },
          team: { id: "1" },
          text: "A Smith 45 Yd Interception Return (B Jones Kick)",
        },
        {
          type: { abbreviation: "TD" },
          team: { id: "1" },
          text: "C Lee 90 Yd Kickoff Return (B Jones Kick)",
        },
        {
          type: { abbreviation: "TD" },
          team: { id: "1" },
          text: "D Ray 12 Yd Blocked Punt Return (B Jones Kick)",
        },
        {
          type: { abbreviation: "TD" },
          team: { id: "1" },
          text: "E Fox 10 Yd pass from G Hill (B Jones Kick)",
        },
        {
          type: { abbreviation: "SF" },
          team: { id: "1" },
          text: "Team Safety",
        },
      ],
    };
    const [home] = parseEspnBoxScore(payload, "1").defenses;
    expect(home).toMatchObject({
      defensiveTouchdowns: 2,
      returnTouchdowns: 1,
      safeties: 1,
      pointsAllowed: 0,
    });
  });

  it("tolerates a summary with no box score yet", () => {
    const box = parseEspnBoxScore({ header: { id: "9" } }, "9");
    expect(box).toEqual({
      source: "espn",
      sourceGameId: "9",
      players: [],
      defenses: [],
    });
  });
});

describe("ESPN roster", () => {
  const parsed = parseEspnRoster(roster, NORTH_DAKOTA);

  it("asks for the whole roster, not ESPN's default 100", () => {
    expect(espnRosterUrl("155")).toBe(
      "https://site.api.espn.com/apis/site/v2/sports/football/college-football/teams/155/roster?limit=500",
    );
  });

  it("reads every group, with position and class", () => {
    expect(parsed.teamExternalId).toBe(NORTH_DAKOTA);
    expect(parsed.teamName).toBe("North Dakota Fighting Hawks");
    expect(parsed.athletes.length).toBeGreaterThan(0);
    for (const athlete of parsed.athletes) {
      expect(athlete.externalId).toMatch(/^\d+$/);
      expect(athlete.name).not.toBe("");
    }
    expect(parsed.athletes.some((a) => a.position === "RB")).toBe(true);
  });

  it("marks injured and suspended groups", () => {
    const payload = {
      athletes: [
        {
          position: "offense",
          items: [{ id: 1, fullName: "A B", status: { type: "active" } }],
        },
        {
          position: "injuredReserveOrOut",
          items: [{ id: 2, fullName: "C D" }],
        },
        { position: "suspended", items: [{ id: 3, fullName: "E F" }] },
        { position: "offense", items: [{ id: 4 }, "junk"] },
      ],
    };
    expect(
      parseEspnRoster(payload, "9").athletes.map((a) => [
        a.externalId,
        a.status,
      ]),
    ).toEqual([
      ["1", "active"],
      ["2", "out"],
      ["3", "suspended"],
    ]);
  });
});
