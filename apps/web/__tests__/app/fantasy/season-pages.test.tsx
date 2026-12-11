import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  protect: vi.fn(),
  getDraftRoom: vi.fn(),
  getLeagueForMember: vi.fn(),
  getTeamRoster: vi.fn(),
  listFreeAgents: vi.fn(),
  getMatchup: vi.fn(),
  getLeagueActivity: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }));
vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: ReactNode;
    href: string;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@redshirt-sports/auth/server", () => ({
  auth: { protect: mocks.protect },
}));
vi.mock("@redshirt-sports/db/fantasy", () => ({
  getDraftRoom: mocks.getDraftRoom,
  getLeagueForMember: mocks.getLeagueForMember,
  getTeamRoster: mocks.getTeamRoster,
  listFreeAgents: mocks.listFreeAgents,
  getMatchup: mocks.getMatchup,
  getLeagueActivity: mocks.getLeagueActivity,
}));
vi.mock("@/actions/fantasy-draft", () => ({
  autodraftAction: "autodraftAction",
  draftPickAction: "draftPickAction",
  queueAction: "queueAction",
}));
vi.mock("@/actions/fantasy-season", () => ({
  addDropAction: "addDropAction",
  claimAction: "claimAction",
  cancelClaimAction: "cancelClaimAction",
  cancelTradeAction: "cancelTradeAction",
  proposeTradeAction: "proposeTradeAction",
  respondTradeAction: "respondTradeAction",
}));
vi.mock("@/components/fantasy/actions", () => ({
  ActionForm: ({
    action,
    fields,
    label,
    disabled,
    children,
  }: {
    action: string;
    fields: Record<string, string>;
    label: string;
    disabled?: boolean;
    children?: ReactNode;
  }) => (
    <form
      data-action={action}
      data-fields={JSON.stringify(fields)}
      data-disabled={String(Boolean(disabled))}
    >
      {children}
      <button type="submit" disabled={disabled}>
        {label}
      </button>
    </form>
  ),
  DraftClock: (props: Record<string, unknown>) => (
    <p data-testid="clock">{JSON.stringify(props)}</p>
  ),
  ScheduleDraftForm: ({ startsAt }: { startsAt: string | null }) => (
    <form data-testid="schedule" data-starts={String(startsAt)} />
  ),
}));

import { DEFAULT_LEAGUE_SETTINGS } from "@redshirt-sports/fantasy/league";
import { render, screen, within } from "@testing-library/react";

import ActivityPage, {
  Activity,
  ActivitySkeleton,
} from "@/app/fantasy/leagues/[leagueId]/activity/page";
import DraftPage, {
  Draft,
  DraftSkeleton,
} from "@/app/fantasy/leagues/[leagueId]/draft/page";
import MatchupPage, {
  Matchup,
  MatchupSkeleton,
} from "@/app/fantasy/leagues/[leagueId]/matchup/page";
import PlayersPage, {
  Players,
  PlayersSkeleton,
} from "@/app/fantasy/leagues/[leagueId]/players/page";
import TeamPage, {
  Team,
  TeamSkeleton,
} from "@/app/fantasy/leagues/[leagueId]/teams/[teamId]/page";

const LEAGUE_ID = "503936c6-a25f-49d9-ad66-4cec901ecf4a";
const TEAM_ID = "7d8b3b9e-1f4c-4f3a-9a52-0c1d2e3f4a5b";
const MY_TEAM = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const params = Promise.resolve({ leagueId: LEAGUE_ID });
const search = (values: Record<string, string> = {}) => Promise.resolve(values);

const league = (overrides: Record<string, unknown> = {}) => ({
  id: LEAGUE_ID,
  seasonId: "season-1",
  name: "Big Sky Bash",
  status: "in_season",
  inviteCode: "ABCD2345",
  settings: DEFAULT_LEAGUE_SETTINGS,
  firstWeek: 1,
  lastRegularWeek: 4,
  isCommissioner: false,
  myTeamId: MY_TEAM,
  teams: [],
  ...overrides,
});

async function expectNotFound(promise: Promise<unknown>) {
  await expect(promise).rejects.toThrow("NEXT_NOT_FOUND");
}

const forms = (action: string) =>
  Array.from(document.querySelectorAll(`form[data-action="${action}"]`));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.protect.mockResolvedValue({ userId: "user_1" });
});

describe("page shells", () => {
  it("stream behind skeletons", () => {
    for (const page of [
      DraftPage({ params, searchParams: search() }),
      PlayersPage({ params, searchParams: search() }),
      MatchupPage({ params, searchParams: search() }),
      ActivityPage({ params }),
      TeamPage({
        params: Promise.resolve({ leagueId: LEAGUE_ID, teamId: TEAM_ID }),
      }),
    ]) {
      expect(page.type).toBe("div");
    }
    for (const Skeleton of [
      DraftSkeleton,
      PlayersSkeleton,
      MatchupSkeleton,
      ActivitySkeleton,
      TeamSkeleton,
    ]) {
      const { container, unmount } = render(<Skeleton />);
      expect(container.querySelector("[aria-busy=true]")).not.toBeNull();
      unmount();
    }
  });
});

const athlete = (name: string, overrides: Record<string, unknown> = {}) => ({
  athleteId: `id-${name}`,
  name,
  position: "RB",
  school: "Montana",
  status: "active",
  points: 120.25,
  waiversClearAt: null,
  ...overrides,
});

const room = (overrides: Record<string, unknown> = {}) => ({
  leagueId: LEAGUE_ID,
  leagueName: "Big Sky Bash",
  status: "live",
  startsAt: new Date("2027-08-29T23:00:00Z"),
  currentPick: 3,
  pickDeadline: new Date("2027-08-29T23:03:00Z"),
  rounds: 2,
  pickSeconds: 90,
  isCommissioner: false,
  myTeamId: "t1",
  onClockTeamId: "t2",
  teams: [
    { id: "t1", name: "Hawks", autodraft: false },
    { id: "t2", name: "Bison", autodraft: true },
  ],
  picks: [
    {
      overall: 1,
      round: 1,
      teamId: "t1",
      athleteId: "p1",
      name: "Pat Passer",
      position: "QB",
      school: "Montana",
      isAuto: false,
    },
    {
      overall: 2,
      round: 1,
      teamId: "t2",
      athleteId: "p2",
      name: "Ron Runner",
      position: "RB",
      school: null,
      isAuto: true,
    },
  ],
  queue: [{ athleteId: "id-Wes", name: "Wes", position: "WR", school: null }],
  available: [
    athlete("Wes", { position: "WR" }),
    athlete("Kai", { school: null }),
  ],
  ...overrides,
});

describe("draft room", () => {
  it("404s for a bad id or a non-member", async () => {
    await expectNotFound(
      Draft({
        params: Promise.resolve({ leagueId: "x" }),
        searchParams: search(),
      }),
    );
    mocks.getDraftRoom.mockResolvedValueOnce(null);
    await expectNotFound(Draft({ params, searchParams: search() }));
  });

  it("shows the board, the clock and who's up", async () => {
    mocks.getDraftRoom.mockResolvedValueOnce(room());
    render(
      await Draft({ params, searchParams: search({ q: "wes", pos: "OL" }) }),
    );
    expect(mocks.getDraftRoom).toHaveBeenCalledWith({
      leagueId: LEAGUE_ID,
      userId: "user_1",
      search: "wes",
      position: undefined,
    });
    expect(screen.getByText("Bison is on the clock")).toBeInTheDocument();
    expect(
      screen.getByText("Round 2, pick 3 · 90 seconds a pick"),
    ).toBeInTheDocument();
    expect(JSON.parse(screen.getByTestId("clock").textContent!)).toMatchObject({
      status: "live",
      deadline: "2027-08-29T23:03:00.000Z",
    });
    // Not my turn: Draft is off; a queued player can't be queued again.
    expect(
      forms("draftPickAction").map((f) => f.getAttribute("data-disabled")),
    ).toEqual(["true", "true"]);
    expect(screen.getByRole("button", { name: "Queued" })).toBeDisabled();
    expect(screen.getByText("WR · Montana")).toBeInTheDocument();
    expect(screen.getAllByText("RB")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Turn on autodraft" }),
    ).toBeInTheDocument();
    expect(forms("queueAction")).toHaveLength(5);
    // Board: round 2 runs backwards, so pick 3 is Bison's and 4 is Hawks'.
    const board = screen.getAllByRole("table").at(-1)!;
    const rows = within(board).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("1Pat PasserQBRon RunnerRB · auto");
    expect(rows[2]).toHaveTextContent("243");
    expect(screen.queryByTestId("schedule")).toBeNull();
  });

  it("enables drafting on my turn and shows an empty search", async () => {
    mocks.getDraftRoom.mockResolvedValueOnce(
      room({
        onClockTeamId: "t1",
        available: [],
        queue: [],
        teams: [
          { id: "t1", name: "Hawks", autodraft: true },
          { id: "t2", name: "Bison", autodraft: false },
        ],
      }),
    );
    render(await Draft({ params, searchParams: search({ pos: "WR" }) }));
    expect(mocks.getDraftRoom).toHaveBeenCalledWith(
      expect.objectContaining({ position: "WR", search: undefined }),
    );
    expect(screen.getByText("You're on the clock")).toBeInTheDocument();
    expect(screen.getByText("No players match.")).toBeInTheDocument();
    expect(screen.getByText(/Queue players to draft/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Turn off autodraft" }),
    ).toBeInTheDocument();
  });

  it("lets the commissioner schedule a draft that hasn't started", async () => {
    mocks.getDraftRoom.mockResolvedValueOnce(
      room({
        status: "scheduled",
        isCommissioner: true,
        onClockTeamId: null,
        pickDeadline: null,
        picks: [],
      }),
    );
    render(await Draft({ params, searchParams: search() }));
    expect(screen.getByText(/^Starts Sun, Aug 29/)).toBeInTheDocument();
    expect(screen.getByText("Waiting to start")).toBeInTheDocument();
    expect(screen.getByTestId("schedule")).toHaveAttribute(
      "data-starts",
      "2027-08-29T23:00:00.000Z",
    );
  });

  it("says when no time is set, without the form for others", async () => {
    mocks.getDraftRoom.mockResolvedValueOnce(
      room({
        status: "scheduled",
        startsAt: null,
        pickDeadline: null,
        onClockTeamId: null,
      }),
    );
    render(await Draft({ params, searchParams: search() }));
    expect(
      screen.getByText("The commissioner hasn't set a draft time."),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("schedule")).toBeNull();
    mocks.getDraftRoom.mockResolvedValueOnce(
      room({
        status: "scheduled",
        startsAt: null,
        isCommissioner: true,
        onClockTeamId: null,
      }),
    );
    render(await Draft({ params, searchParams: search() }));
    expect(screen.getByTestId("schedule")).toHaveAttribute(
      "data-starts",
      "null",
    );
  });

  it("shows only the board once the draft is over", async () => {
    mocks.getDraftRoom.mockResolvedValueOnce(
      room({ status: "complete", onClockTeamId: null, available: [] }),
    );
    render(await Draft({ params, searchParams: search() }));
    expect(screen.getByText("The draft is over.")).toBeInTheDocument();
    expect(screen.getByText("Rosters are set")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Available" })).toBeNull();
  });
});

const roster = (overrides: Record<string, unknown> = {}) => ({
  teamId: MY_TEAM,
  name: "Hawks",
  isMine: true,
  players: [
    {
      athleteId: "r1",
      name: "Pat Passer",
      position: "QB",
      school: "Montana",
      slot: "QB",
      seasonPoints: 88.5,
    },
    {
      athleteId: "r2",
      name: "Ben Ch",
      position: "WR",
      school: null,
      slot: "BENCH",
      seasonPoints: 0,
    },
  ],
  ...overrides,
});

describe("players page", () => {
  it("404s for a bad id or a non-member", async () => {
    await expectNotFound(
      Players({
        params: Promise.resolve({ leagueId: "x" }),
        searchParams: search(),
      }),
    );
    mocks.getLeagueForMember.mockResolvedValueOnce(null);
    await expectNotFound(Players({ params, searchParams: search() }));
  });

  it("waits for the draft, and closes after the season", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(
      league({ status: "drafting" }),
    );
    render(await Players({ params, searchParams: search() }));
    expect(
      screen.getByText("Free agency opens when the draft is done."),
    ).toBeInTheDocument();
    mocks.getLeagueForMember.mockResolvedValueOnce(
      league({ status: "complete" }),
    );
    render(await Players({ params, searchParams: search() }));
    expect(screen.getByText("The season is over.")).toBeInTheDocument();
    expect(mocks.listFreeAgents).not.toHaveBeenCalled();
  });

  it("offers adds, waiver claims and a drop to go with them", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.listFreeAgents.mockResolvedValueOnce([
      athlete("Free"),
      athlete("Held", {
        school: null,
        waiversClearAt: new Date("2026-09-09T10:00:00Z"),
      }),
    ]);
    mocks.getTeamRoster.mockResolvedValueOnce(roster());
    render(
      await Players({ params, searchParams: search({ q: "x", pos: "RB" }) }),
    );
    expect(mocks.listFreeAgents).toHaveBeenCalledWith({
      leagueId: LEAGUE_ID,
      userId: "user_1",
      search: "x",
      position: "RB",
    });
    expect(forms("addDropAction")).toHaveLength(1);
    expect(forms("claimAction")).toHaveLength(1);
    expect(
      screen.getByText(/RB · waivers until Wed, Sep 9/),
    ).toBeInTheDocument();
    expect(
      within(screen.getByLabelText("Drop for Free")).getAllByRole("option"),
    ).toHaveLength(3);
    expect(screen.getAllByText("120.3")).toHaveLength(2);
  });

  it("says when nothing matches", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.listFreeAgents.mockResolvedValueOnce([athlete("Solo")]);
    mocks.getTeamRoster.mockResolvedValueOnce(null);
    render(await Players({ params, searchParams: search() }));
    expect(
      within(screen.getByLabelText("Drop for Solo")).getAllByRole("option"),
    ).toHaveLength(1);
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.listFreeAgents.mockResolvedValueOnce([]);
    mocks.getTeamRoster.mockResolvedValueOnce(roster());
    render(await Players({ params, searchParams: search() }));
    expect(screen.getByText("No players match.")).toBeInTheDocument();
  });
});

describe("team page", () => {
  const teamParams = (teamId = TEAM_ID) =>
    Promise.resolve({ leagueId: LEAGUE_ID, teamId });

  it("404s for bad ids, outsiders and other leagues' teams", async () => {
    await expectNotFound(Team({ params: teamParams("x") }));
    mocks.getLeagueForMember.mockResolvedValueOnce(null);
    await expectNotFound(Team({ params: teamParams() }));
    expect(mocks.getTeamRoster).not.toHaveBeenCalled();
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.getTeamRoster.mockResolvedValueOnce(null);
    await expectNotFound(Team({ params: teamParams() }));
  });

  it("lets me drop my own players in season", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.getTeamRoster.mockResolvedValueOnce(roster());
    render(await Team({ params: teamParams(MY_TEAM) }));
    expect(forms("addDropAction")).toHaveLength(2);
    expect(screen.getByText("Bench")).toBeInTheDocument();
    expect(screen.getByText("QB · Montana")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Offer a trade" })).toBeNull();
    expect(mocks.getTeamRoster).toHaveBeenCalledTimes(1);
  });

  it("offers a trade with another team", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.getTeamRoster
      .mockResolvedValueOnce(
        roster({ teamId: TEAM_ID, name: "Bison", isMine: false }),
      )
      .mockResolvedValueOnce(roster());
    render(await Team({ params: teamParams() }));
    expect(forms("addDropAction")).toHaveLength(0);
    const [offer] = forms("proposeTradeAction");
    expect(JSON.parse(offer!.getAttribute("data-fields")!)).toEqual({
      leagueId: LEAGUE_ID,
      recipientTeamId: TEAM_ID,
    });
    expect(
      within(screen.getByRole("group", { name: "You give" })).getAllByRole(
        "checkbox",
      ),
    ).toHaveLength(2);
  });

  it("shows an empty roster before the draft, read-only", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(
      league({ status: "drafting" }),
    );
    mocks.getTeamRoster.mockResolvedValueOnce(
      roster({ players: [], isMine: false }),
    );
    render(await Team({ params: teamParams() }));
    expect(
      screen.getByText("No players yet. Rosters fill at the draft."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Offer a trade" })).toBeNull();
  });
});

const side = (name: string, points: number, seed: number | null = null) => ({
  teamId: `team-${name}`,
  name,
  seed,
  points,
  starters: [
    {
      athleteId: `${name}-qb`,
      name: `${name} QB`,
      position: "QB",
      school: name === "Hawks" ? "Montana" : null,
      schoolLogo: null,
      schoolLogoDark: null,
      slot: "QB",
      points: points || null,
    },
  ],
});

const matchup = (overrides: Record<string, unknown> = {}) => ({
  week: {
    id: "w3",
    number: 3,
    startsAt: new Date("2026-09-15T04:00:00Z"),
    endsAt: new Date("2026-09-22T04:00:00Z"),
  },
  weeks: [{ number: 2 }, { number: 3 }],
  isPlayoff: false,
  isFinal: false,
  preset: "half-ppr",
  home: side("Hawks", 101.5),
  away: side("Bison", 99),
  ...overrides,
});

describe("matchup page", () => {
  it("404s for a bad id or a non-member", async () => {
    await expectNotFound(
      Matchup({
        params: Promise.resolve({ leagueId: "x" }),
        searchParams: search(),
      }),
    );
    mocks.getLeagueForMember.mockResolvedValueOnce(null);
    await expectNotFound(Matchup({ params, searchParams: search() }));
  });

  it("explains a week with no game", async () => {
    mocks.getLeagueForMember.mockResolvedValue(league());
    mocks.getMatchup.mockResolvedValue(null);
    render(await Matchup({ params, searchParams: search() }));
    expect(
      screen.getByText("You don't have a game scheduled yet."),
    ).toBeInTheDocument();
    render(await Matchup({ params, searchParams: search({ week: "9" }) }));
    expect(screen.getByText("You don't play that week.")).toBeInTheDocument();
    expect(mocks.getMatchup).toHaveBeenLastCalledWith(
      expect.objectContaining({ weekNumber: 9 }),
    );
  });

  it("shows both sides with live points", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.getMatchup.mockResolvedValueOnce(matchup());
    render(await Matchup({ params, searchParams: search({ week: "abc" }) }));
    expect(mocks.getMatchup).toHaveBeenCalledWith(
      expect.objectContaining({ weekNumber: undefined }),
    );
    expect(screen.getByText("Week 3 · Sep 15 – Sep 21")).toBeInTheDocument();
    expect(screen.getByText("QB · Montana")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "3" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const totals = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.nextElementSibling!);
    expect(totals.map((total) => total.textContent)).toEqual(["101.5", "99.0"]);
    expect(totals[0]!.className).not.toContain("muted");
    expect(totals[1]!.className).toContain("muted");
  });

  it("goes live only while its week is in play and unscored", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-09-19T20:00:00Z"));
      mocks.getLeagueForMember.mockResolvedValue(league());
      mocks.getMatchup.mockResolvedValueOnce(matchup());
      const { unmount } = render(
        await Matchup({ params, searchParams: search() }),
      );
      expect(
        screen.getByText("Live · points update every minute"),
      ).toBeInTheDocument();
      unmount();

      mocks.getMatchup.mockResolvedValueOnce(matchup({ isFinal: true }));
      render(await Matchup({ params, searchParams: search() }));
      expect(screen.queryByText(/^Live/)).toBeNull();

      vi.setSystemTime(new Date("2026-09-14T20:00:00Z"));
      mocks.getMatchup.mockResolvedValueOnce(matchup());
      render(await Matchup({ params, searchParams: search() }));
      expect(screen.queryByText(/^Live/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks playoff games, seeds and byes", async () => {
    mocks.getLeagueForMember.mockResolvedValue(league());
    mocks.getMatchup.mockResolvedValueOnce(
      matchup({
        isPlayoff: true,
        isFinal: true,
        home: side("Hawks", 0, 1),
        away: side("Bison", 10, 4),
      }),
    );
    render(await Matchup({ params, searchParams: search() }));
    expect(screen.getByText(/· Playoffs · Final$/)).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();
    expect(screen.getByText("–")).toBeInTheDocument();

    mocks.getMatchup.mockResolvedValueOnce(
      matchup({ isPlayoff: true, away: null }),
    );
    render(await Matchup({ params, searchParams: search() }));
    expect(screen.getByText("A first-round bye.")).toBeInTheDocument();
    mocks.getMatchup.mockResolvedValueOnce(matchup({ away: null }));
    render(await Matchup({ params, searchParams: search() }));
    expect(screen.getByText("A bye week: no opponent.")).toBeInTheDocument();
  });
});

const activity = (overrides: Record<string, unknown> = {}) => ({
  myTeamId: "mine",
  transactions: [],
  claims: [],
  trades: [],
  ...overrides,
});

const trade = (overrides: Record<string, unknown> = {}) => ({
  id: "o1",
  status: "pending",
  proposerTeamId: "them",
  recipientTeamId: "mine",
  proposer: "Bison",
  recipient: "Hawks",
  message: null,
  items: [
    { athleteId: "a", name: "Ann", fromTeamId: "them" },
    { athleteId: "b", name: "Bo", fromTeamId: "mine" },
  ],
  ...overrides,
});

describe("activity page", () => {
  it("404s for a bad id or a non-member", async () => {
    await expectNotFound(
      Activity({ params: Promise.resolve({ leagueId: "x" }) }),
    );
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.getLeagueActivity.mockResolvedValueOnce(null);
    await expectNotFound(Activity({ params }));
    mocks.getLeagueForMember.mockResolvedValueOnce(null);
    mocks.getLeagueActivity.mockResolvedValueOnce(activity());
    await expectNotFound(Activity({ params }));
  });

  it("says when there's nothing yet", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.getLeagueActivity.mockResolvedValueOnce(activity());
    render(await Activity({ params }));
    expect(screen.getByText(/No offers yet/)).toBeInTheDocument();
    expect(screen.getByText(/Claim a player on waivers/)).toBeInTheDocument();
    expect(screen.getByText("No moves yet.")).toBeInTheDocument();
  });

  it("lets me answer offers, withdraw mine and cancel claims", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.getLeagueActivity.mockResolvedValueOnce(
      activity({
        trades: [
          trade({ message: "Fair?" }),
          trade({
            id: "o2",
            proposerTeamId: "mine",
            recipientTeamId: "them",
            proposer: "Hawks",
            recipient: "Bison",
            items: [],
          }),
          trade({ id: "o3", status: "accepted" }),
          trade({ id: "o4", status: "mystery" }),
        ],
        claims: [
          {
            id: "c1",
            add: "Cal",
            drop: "Dee",
            status: "pending",
            reason: null,
          },
          { id: "c2", add: "Eve", drop: null, status: "won", reason: null },
          { id: "c3", add: "Fay", drop: null, status: "lost", reason: "taken" },
          { id: "c4", add: "Gus", drop: null, status: "lost", reason: null },
        ],
        transactions: [
          {
            id: "x1",
            kind: "add",
            teamName: "Hawks",
            added: "Cal",
            dropped: "Dee",
            createdAt: new Date("2026-09-09T15:00:00Z"),
          },
          {
            id: "x2",
            kind: "odd",
            teamName: "Bison",
            added: null,
            dropped: null,
            createdAt: null,
          },
        ],
      }),
    );
    render(await Activity({ params }));
    expect(
      screen.getAllByText(
        (_, el) =>
          el?.tagName === "P" &&
          el.textContent === "Bison sends Ann to Hawks for Bo",
      ),
    ).toHaveLength(3);
    expect(screen.getByText("“Fair?”")).toBeInTheDocument();
    expect(forms("respondTradeAction")).toHaveLength(2);
    expect(forms("cancelTradeAction")).toHaveLength(1);
    expect(screen.getByText("Done")).toBeInTheDocument();
    expect(screen.getByText("mystery")).toBeInTheDocument();
    expect(forms("cancelClaimAction")).toHaveLength(1);
    expect(
      screen.getByText("lost: another team got him first"),
    ).toBeInTheDocument();
    expect(screen.getByText("lost: it didn't go through")).toBeInTheDocument();
    expect(screen.getByText("won")).toBeInTheDocument();
    expect(screen.getByText(/Added · \+Cal · −Dee/)).toBeInTheDocument();
    expect(screen.getByText(/· odd$/)).toBeInTheDocument();
    expect(screen.getByText(/^Wed, Sep 9/)).toBeInTheDocument();
  });
});
