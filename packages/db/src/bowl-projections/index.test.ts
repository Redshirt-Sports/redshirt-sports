import { describe, expect, it } from "vitest";

import {
  type BowlPick,
  type BowlSeasonGame,
  bowlGamesForKind,
  bowlPlayoffLabel,
  bowlTeamName,
  buildBowlMatchups,
  isBowlPlayoffRound,
} from ".";
import { bowlInvalidationTags } from "./cache-tags";

function game(
  id: string,
  name: string,
  kickoffAt: string | null,
): BowlSeasonGame {
  return {
    id,
    bowlSanityId: `bowl-${id}`,
    name,
    shortName: name,
    slug: id,
    logo: null,
    siteLabel: null,
    kickoffAt: kickoffAt ? new Date(kickoffAt) : null,
    kickoffTimeTba: false,
    tieIns: [],
    playoffRound: null,
  };
}

function pick(
  seasonGameId: string,
  side: "a" | "b",
  schoolId: string,
): BowlPick {
  return {
    seasonGameId,
    side,
    team: {
      schoolId,
      name: schoolId,
      shortName: null,
      abbreviation: null,
      slug: null,
      image: null,
    },
    replaces: null,
  };
}

describe("buildBowlMatchups", () => {
  it("orders bowls by kickoff, undated last and ties by name, and fills sides", () => {
    const games = [
      game("undated", "Arizona", null),
      game("late", "Citrus", "2026-12-31T20:00:00Z"),
      game("early-b", "Frisco", "2026-12-20T20:00:00Z"),
      game("early-a", "Cure", "2026-12-20T20:00:00Z"),
    ];
    const matchups = buildBowlMatchups(games, [
      pick("late", "a", "alabama"),
      pick("late", "b", "indiana"),
      pick("early-a", "b", "tulane"),
    ]);

    expect(matchups.map((matchup) => matchup.game.id)).toEqual([
      "early-a",
      "early-b",
      "late",
      "undated",
    ]);
    expect(matchups[2]!.a?.team.schoolId).toBe("alabama");
    expect(matchups[2]!.b?.team.schoolId).toBe("indiana");
    expect(matchups[0]!.a).toBeNull();
    expect(matchups[0]!.b?.team.schoolId).toBe("tulane");
    // The input isn't reordered in place.
    expect(games[0]!.id).toBe("undated");
  });

  it("orders two undated bowls by name", () => {
    const matchups = buildBowlMatchups(
      [game("b", "Pinstripe", null), game("a", "Hawai'i", null)],
      [],
    );
    expect(matchups.map((matchup) => matchup.game.id)).toEqual(["a", "b"]);
  });
});

describe("bowlTeamName", () => {
  it("falls back from short name to name to a placeholder", () => {
    expect(bowlTeamName({ shortName: "Kansas St", name: "Kansas State" })).toBe(
      "Kansas St",
    );
    expect(bowlTeamName({ shortName: null, name: "Kansas State" })).toBe(
      "Kansas State",
    );
    expect(bowlTeamName({ shortName: null, name: null })).toBe("Team");
  });
});

describe("bowlInvalidationTags", () => {
  it("expires the season, plus the projection when given", () => {
    expect(bowlInvalidationTags({ sportSlug: "football", year: 2026 })).toEqual(
      ["bowls", "bowls:football:2026"],
    );
    expect(
      bowlInvalidationTags({
        sportSlug: "football",
        year: 2026,
        projectionId: "p1",
      }),
    ).toEqual(["bowls", "bowls:football:2026", "bowls:projection:p1"]);
  });
});

describe("playoff bowls", () => {
  const gator = game("gator", "Gator Bowl", null);
  const sugar = {
    ...game("sugar", "Sugar Bowl", null),
    playoffRound: "semifinal" as const,
  };

  it("leaves them out of a writer's projection only", () => {
    expect(bowlGamesForKind([gator, sugar], "projection")).toEqual([gator]);
    expect(bowlGamesForKind([gator, sugar], "official")).toEqual([
      gator,
      sugar,
    ]);
  });

  it("names the round", () => {
    expect(bowlPlayoffLabel("quarterfinal")).toBe("CFP Quarterfinal");
    expect(bowlPlayoffLabel("semifinal")).toBe("CFP Semifinal");
  });

  it("knows the rounds a bowl can host", () => {
    expect(isBowlPlayoffRound("semifinal")).toBe(true);
    expect(isBowlPlayoffRound("final")).toBe(false);
    expect(isBowlPlayoffRound(null)).toBe(false);
  });
});
