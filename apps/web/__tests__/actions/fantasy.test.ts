const mocks = vi.hoisted(() => ({
  protect: vi.fn(),
  currentUser: vi.fn(),
  createLeague: vi.fn(),
  joinLeague: vi.fn(),
  lockLeague: vi.fn(),
  saveLineup: vi.fn(),
  getFantasySeason: vi.fn(),
  createUser: vi.fn(),
  getSportIdBySlug: vi.fn(),
  getUserDisplayFields: vi.fn(),
  capture: vi.fn(),
  refresh: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("@redshirt-sports/auth/server", () => ({
  auth: { protect: mocks.protect },
  currentUser: mocks.currentUser,
}));

vi.mock("@redshirt-sports/db/fantasy", async () => {
  class FantasyError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    FantasyError,
    createLeague: mocks.createLeague,
    joinLeague: mocks.joinLeague,
    lockLeague: mocks.lockLeague,
    saveLineup: mocks.saveLineup,
    getFantasySeason: mocks.getFantasySeason,
  };
});

vi.mock("@redshirt-sports/db/queries", () => ({
  createUser: mocks.createUser,
  getSportIdBySlug: mocks.getSportIdBySlug,
  getUserDisplayFields: mocks.getUserDisplayFields,
}));

vi.mock("@sentry/nextjs", () => ({ captureException: mocks.capture }));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import { FantasyError } from "@redshirt-sports/db/fantasy";

import {
  createLeagueAction,
  joinLeagueAction,
  lockLeagueAction,
  saveLineupAction,
} from "@/features/fantasy/fantasy-actions";
import { IDLE } from "@/features/fantasy/fantasy-format";

function form(values: Record<string, string | Blob>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
}

const league = {
  name: "Big Sky Bash",
  teamName: "Hawks",
  teamCount: "8",
  scoringPreset: "ppr",
  playoffTeams: "4",
};

const rule = (message: string) =>
  new (FantasyError as unknown as new (c: string, m: string) => Error)(
    "full",
    message,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.protect.mockResolvedValue({ userId: "user_1" });
  mocks.getUserDisplayFields.mockResolvedValue({ firstName: "A" });
  mocks.getSportIdBySlug.mockResolvedValue("sport-1");
  mocks.getFantasySeason.mockResolvedValue({ id: "season-1", year: 2027 });
  mocks.createLeague.mockResolvedValue({ leagueId: "league-1" });
  mocks.joinLeague.mockResolvedValue({ leagueId: "league-2" });
});

describe("createLeagueAction", () => {
  it("creates the league in the current season and opens it", async () => {
    await expect(createLeagueAction(IDLE, form(league))).rejects.toThrow(
      "NEXT_REDIRECT:/fantasy/leagues/league-1",
    );
    expect(mocks.createLeague).toHaveBeenCalledWith({
      userId: "user_1",
      seasonId: "season-1",
      name: "Big Sky Bash",
      teamName: "Hawks",
      settings: expect.objectContaining({
        teamCount: 8,
        scoringPreset: "ppr",
        playoffTeams: 4,
      }),
    });
    expect(mocks.createUser).not.toHaveBeenCalled();
  });

  it("adds the user row when Clerk's webhook hasn't yet", async () => {
    mocks.getUserDisplayFields.mockResolvedValue(undefined);
    mocks.currentUser.mockResolvedValueOnce({
      firstName: "Pat",
      lastName: "Lee",
    });
    await expect(createLeagueAction(IDLE, form(league))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(mocks.createUser).toHaveBeenCalledWith({
      id: "user_1",
      firstName: "Pat",
      lastName: "Lee",
    });

    mocks.currentUser.mockResolvedValueOnce(null);
    await expect(createLeagueAction(IDLE, form(league))).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(mocks.createUser).toHaveBeenLastCalledWith({
      id: "user_1",
      firstName: "",
      lastName: "",
    });
  });

  it("says what's wrong with the form", async () => {
    expect(
      await createLeagueAction(IDLE, form({ ...league, name: "ab" })),
    ).toEqual({
      status: "error",
      message: "League names need at least 3 characters.",
    });
    expect(await createLeagueAction(IDLE, form({}))).toMatchObject({
      status: "error",
    });
    expect(mocks.createLeague).not.toHaveBeenCalled();
  });

  it("refuses when there's no season to play", async () => {
    mocks.getSportIdBySlug.mockResolvedValueOnce(null);
    expect(await createLeagueAction(IDLE, form(league))).toEqual({
      status: "error",
      message: "There's no season to play yet.",
    });
    mocks.getFantasySeason.mockResolvedValueOnce(null);
    expect((await createLeagueAction(IDLE, form(league))).status).toBe("error");
  });

  it("reports unexpected failures to Sentry", async () => {
    const boom = new Error("db down");
    mocks.createLeague.mockRejectedValueOnce(boom);
    expect(await createLeagueAction(IDLE, form(league))).toEqual({
      status: "error",
      message: "Something went wrong. Try again in a minute.",
    });
    expect(mocks.capture).toHaveBeenCalledWith(boom);
  });
});

describe("joinLeagueAction", () => {
  it("joins with the code and opens the league", async () => {
    await expect(
      joinLeagueAction(
        IDLE,
        form({ inviteCode: " abcd-2345 ", teamName: "Bison" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/fantasy/leagues/league-2");
    expect(mocks.joinLeague).toHaveBeenCalledWith({
      userId: "user_1",
      inviteCode: "abcd-2345",
      teamName: "Bison",
    });
  });

  it("needs a code and a team name", async () => {
    expect(
      await joinLeagueAction(IDLE, form({ teamName: "Bison" })),
    ).toMatchObject({ message: "Enter the invite code you were sent." });
    expect(
      await joinLeagueAction(IDLE, form({ inviteCode: "X", teamName: "B" })),
    ).toMatchObject({ message: "Team names need at least 2 characters." });
  });

  it("passes a broken rule through as the message", async () => {
    mocks.joinLeague.mockRejectedValueOnce(rule("This league is full."));
    expect(
      await joinLeagueAction(IDLE, form({ inviteCode: "X", teamName: "Bi" })),
    ).toEqual({ status: "error", message: "This league is full." });
    expect(mocks.capture).not.toHaveBeenCalled();
  });
});

describe("lockLeagueAction", () => {
  it("locks the league and refreshes the page", async () => {
    mocks.lockLeague.mockResolvedValueOnce({
      firstWeek: 1,
      lastRegularWeek: 11,
    });
    expect(
      await lockLeagueAction(IDLE, form({ leagueId: "league-1" })),
    ).toEqual({
      status: "saved",
      message: "Locked. The regular season runs weeks 1–11.",
    });
    expect(mocks.lockLeague).toHaveBeenCalledWith(
      expect.objectContaining({ leagueId: "league-1", userId: "user_1" }),
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("explains why it couldn't", async () => {
    mocks.lockLeague.mockRejectedValueOnce(rule("Too early."));
    expect(await lockLeagueAction(IDLE, form({}))).toEqual({
      status: "error",
      message: "Too early.",
    });
  });
});

describe("saveLineupAction", () => {
  it("saves every player's slot", async () => {
    expect(
      await saveLineupAction(
        IDLE,
        form({
          teamId: "team-1",
          fantasyWeekId: "week-1",
          "slot:a1": "QB",
          "slot:a2": "BENCH",
        }),
      ),
    ).toEqual({ status: "saved", message: "Lineup saved." });
    expect(mocks.saveLineup).toHaveBeenCalledWith(
      expect.objectContaining({
        teamId: "team-1",
        userId: "user_1",
        fantasyWeekId: "week-1",
        entries: [
          { athleteId: "a1", slot: "QB" },
          { athleteId: "a2", slot: "BENCH" },
        ],
      }),
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("refuses a slot that doesn't exist", async () => {
    for (const value of ["SS", new Blob(["x"])]) {
      expect(await saveLineupAction(IDLE, form({ "slot:a1": value }))).toEqual({
        status: "error",
        message: "Pick a slot for every player.",
      });
    }
    expect(mocks.saveLineup).not.toHaveBeenCalled();
  });

  it("explains a lineup the rules reject", async () => {
    mocks.saveLineup.mockRejectedValueOnce(rule("Locked player."));
    expect(await saveLineupAction(IDLE, form({}))).toEqual({
      status: "error",
      message: "Locked player.",
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
