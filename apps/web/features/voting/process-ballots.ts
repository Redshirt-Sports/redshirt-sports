import type { Ballot } from "@/types";

export const transformBallotToTeamIds = (
  ballot: Array<Pick<Ballot, "teamId" | "rank">>,
) => {
  return ballot.map((b) => ({ id: b.teamId, rank: b.rank }));
};
