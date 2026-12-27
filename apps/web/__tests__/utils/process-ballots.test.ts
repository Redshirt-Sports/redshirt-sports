import { transformBallotToTeamIds } from "@/features/voting/process-ballots";
import type { Ballot } from "@/types";

function createVote(teamId: string, rank: number): Ballot {
  return {
    id: `entry-${rank}`,
    userId: "user-1",
    division: "fbs",
    week: 1,
    year: 2025,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    teamId,
    rank,
    points: 26 - rank,
  };
}

describe("transformBallotToTeamIds", () => {
  it("maps ballot entries to id and rank pairs", () => {
    const result = transformBallotToTeamIds([
      createVote("team-a", 1),
      createVote("team-b", 2),
    ]);

    expect(result).toEqual([
      { id: "team-a", rank: 1 },
      { id: "team-b", rank: 2 },
    ]);
  });
});
