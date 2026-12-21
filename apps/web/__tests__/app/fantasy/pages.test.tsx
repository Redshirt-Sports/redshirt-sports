import type { ReactElement, ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  protect: vi.fn(),
  listLeaguesForUser: vi.fn(),
  getLeagueForMember: vi.fn(),
  getLeagueSchedule: vi.fn(),
  loadFantasyWeeks: vi.fn(),
  currentOrNextWeek: vi.fn(),
  getLineup: vi.fn(),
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
  listLeaguesForUser: mocks.listLeaguesForUser,
  getLeagueForMember: mocks.getLeagueForMember,
  getLeagueSchedule: mocks.getLeagueSchedule,
  loadFantasyWeeks: mocks.loadFantasyWeeks,
  currentOrNextWeek: mocks.currentOrNextWeek,
  getLineup: mocks.getLineup,
}));
vi.mock("@/features/fantasy/components/forms", () => ({
  CreateLeagueForm: () => <form data-testid="create" />,
  JoinLeagueForm: () => <form data-testid="join" />,
  LockLeagueForm: ({ disabled }: { disabled: boolean }) => (
    <form data-testid="lock" data-disabled={String(disabled)} />
  ),
  LineupForm: ({
    rows,
    editable,
  }: {
    rows: { name: string; slot: string; slots: string[]; matchup: string }[];
    editable: boolean;
  }) => (
    <ol data-testid="lineup" data-editable={String(editable)}>
      {rows.map((row) => (
        <li key={row.name}>
          {row.slot} {row.name} [{row.slots.join(",")}] {row.matchup}
        </li>
      ))}
    </ol>
  ),
}));

import { DEFAULT_LEAGUE_SETTINGS } from "@redshirt-sports/fantasy/league";
import { render, screen, within } from "@testing-library/react";
import { Suspense } from "react";

import LineupPage from "@/app/fantasy/leagues/[leagueId]/lineup/page";
import LeaguePage from "@/app/fantasy/leagues/[leagueId]/page";
import FantasyPage from "@/app/fantasy/page";
import { League, LeagueSkeleton } from "@/features/fantasy/components/league";
import { Lineup, LineupSkeleton } from "@/features/fantasy/components/lineup";
import {
  MyLeagues,
  MyLeaguesSkeleton,
} from "@/features/fantasy/components/my-leagues";

const LEAGUE_ID = "503936c6-a25f-49d9-ad66-4cec901ecf4a";
const params = Promise.resolve({ leagueId: LEAGUE_ID });

const league = (overrides: Record<string, unknown> = {}) => ({
  id: LEAGUE_ID,
  seasonId: "season-1",
  name: "Big Sky Bash",
  status: "setup",
  inviteCode: "ABCD2345",
  settings: DEFAULT_LEAGUE_SETTINGS,
  firstWeek: null,
  lastRegularWeek: null,
  isCommissioner: true,
  myTeamId: "t1",
  teams: [
    { id: "t1", name: "Hawks", draftPosition: null },
    { id: "t2", name: "Bison", draftPosition: null },
    { id: "t3", name: "Griz", draftPosition: null },
  ],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.protect.mockResolvedValue({ userId: "user_1" });
});

describe("fantasy home", () => {
  it("streams the user's leagues behind a one-row placeholder", () => {
    expect(FantasyPage().type).toBe("div");
    const { container } = render(<MyLeaguesSkeleton />);
    expect(container.querySelectorAll("li")).toHaveLength(1);
  });

  it("says so when they're in no league", async () => {
    mocks.listLeaguesForUser.mockResolvedValueOnce([]);
    render(await MyLeagues());
    expect(mocks.connection).toHaveBeenCalled();
    expect(screen.getByText("You're not in a league yet.")).toBeInTheDocument();
  });

  it("links each league with its status and size", async () => {
    mocks.listLeaguesForUser.mockResolvedValueOnce([
      {
        id: "l1",
        name: "Big Sky Bash",
        status: "in_season",
        teamId: "t1",
        teamName: "Hawks",
        teams: 10,
        isCommissioner: true,
      },
      {
        id: "l2",
        name: "Odd One",
        status: "mystery",
        teamId: "t9",
        teamName: "Bison",
        teams: 4,
        isCommissioner: false,
      },
    ]);
    render(await MyLeagues());
    const [first, second] = screen.getAllByRole("link");
    expect(first).toHaveAttribute("href", "/fantasy/leagues/l1");
    expect(first).toHaveTextContent("Hawks · Commissioner");
    expect(first).toHaveTextContent("In season · 10 teams");
    expect(second).toHaveTextContent("mystery · 4 teams");
    expect(second).not.toHaveTextContent("Commissioner");
  });
});

describe("league page", () => {
  it("wraps the league in a placeholder", async () => {
    const page = LeaguePage({
      params,
      searchParams: Promise.resolve({}),
    }) as ReactElement<{
      children: ReactElement<{ children: Promise<ReactElement> }>;
    }>;
    const suspense = page.props.children;
    expect(suspense.type).toBe(Suspense);
    const league = await suspense.props.children;
    expect(league.type).toBe(League);
    expect(league.props).toEqual({ leagueId: LEAGUE_ID });
    render(<LeagueSkeleton />);
  });

  it("is not found for bad ids and non-members", async () => {
    await expect(League({ leagueId: "nope" })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    mocks.getLeagueForMember.mockResolvedValueOnce(null);
    await expect(League({ leagueId: LEAGUE_ID })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("shows the invite code and the lock to the commissioner while signing up", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    render(await League({ leagueId: LEAGUE_ID }));
    expect(screen.getByText("ABCD2345")).toBeInTheDocument();
    expect(screen.getByTestId("lock")).toHaveAttribute("data-disabled", "true");
    expect(screen.getByRole("heading", { name: "Teams" })).toBeInTheDocument();
    expect(screen.getByText(/3 of 10 teams · Half PPR · 4-team playoff/));
    expect(screen.queryByText("Set your lineup")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Schedule" })).toBeNull();
    expect(mocks.getLeagueSchedule).not.toHaveBeenCalled();
  });

  it("hides the lock from other members", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(
      league({
        isCommissioner: false,
        teams: [1, 2, 3, 4].map((n) => ({
          id: `t${n}`,
          name: `Team ${n}`,
          draftPosition: null,
        })),
        settings: { ...DEFAULT_LEAGUE_SETTINGS, playoffTeams: 0 },
      }),
    );
    render(await League({ leagueId: LEAGUE_ID }));
    expect(screen.getByText("ABCD2345")).toBeInTheDocument();
    expect(screen.queryByTestId("lock")).toBeNull();
    expect(
      screen.getByText(/Taking teams · 4 of 10 teams · Half PPR · No playoffs/),
    );
  });

  it("shows standings and the schedule once locked", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(
      league({ status: "odd", firstWeek: 1, lastRegularWeek: 2 }),
    );
    mocks.getLeagueSchedule.mockResolvedValueOnce([
      {
        week: 1,
        homeTeamId: "t1",
        awayTeamId: "t2",
        homePoints: 101.2,
        awayPoints: 99,
        isFinal: true,
      },
      {
        week: 1,
        homeTeamId: "t3",
        awayTeamId: null,
        homePoints: null,
        awayPoints: null,
        isFinal: true,
      },
      {
        week: 2,
        homeTeamId: "t2",
        awayTeamId: "t3",
        homePoints: null,
        awayPoints: null,
        isFinal: true,
      },
      {
        week: 2,
        homeTeamId: "t1",
        awayTeamId: null,
        homePoints: null,
        awayPoints: null,
        isFinal: false,
      },
    ]);
    render(await League({ leagueId: LEAGUE_ID }));
    expect(screen.getByRole("link", { name: "Lineup" })).toHaveAttribute(
      "href",
      `/fantasy/leagues/${LEAGUE_ID}/lineup`,
    );
    expect(screen.getByRole("link", { name: "League" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Hawks" })).toHaveAttribute(
      "href",
      `/fantasy/leagues/${LEAGUE_ID}/teams/t1`,
    );
    expect(
      screen.queryByRole("link", { name: "Go to the draft room" }),
    ).toBeNull();
    expect(screen.queryByText("ABCD2345")).toBeNull();
    expect(screen.getByText(/^odd · 3 of 10 teams/)).toBeInTheDocument();
    const standings = screen.getAllByRole("table")[0]!;
    const rows = within(standings).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("1Hawks1-0-0101.299.0");
    expect(rows[0]!.className).toContain("font-medium");
    expect(screen.getByText("Hawks vs Bison")).toBeInTheDocument();
    expect(screen.getByText("101.2–99.0")).toBeInTheDocument();
    expect(screen.getByText("0.0–0.0")).toBeInTheDocument();
    expect(screen.getByText("Griz (bye)")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Week 2" })).toBeInTheDocument();
  });
});

describe("league page while drafting", () => {
  it("points everyone at the draft room", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(
      league({ status: "drafting", firstWeek: 1, lastRegularWeek: 2 }),
    );
    mocks.getLeagueSchedule.mockResolvedValueOnce([]);
    render(await League({ leagueId: LEAGUE_ID }));
    expect(
      screen.getByRole("link", { name: "Go to the draft room" }),
    ).toHaveAttribute("href", `/fantasy/leagues/${LEAGUE_ID}/draft`);
  });
});

const week = (number: number) => ({
  id: `w${number}`,
  number,
  startsAt: new Date(Date.UTC(2026, 8, 1 + (number - 1) * 7, 4)),
  endsAt: new Date(Date.UTC(2026, 8, 8 + (number - 1) * 7, 4)),
  games: 40,
  firstKickoffAt: null,
});

const lineupProps = (week?: string) => ({ leagueId: LEAGUE_ID, week });

describe("lineup page", () => {
  it("wraps the lineup in a placeholder", async () => {
    const page = LineupPage({
      params,
      searchParams: Promise.resolve({ week: "2" }),
    }) as ReactElement<{
      children: ReactElement<{ children: Promise<ReactElement> }>;
    }>;
    const lineup = await page.props.children.props.children;
    expect(lineup.type).toBe(Lineup);
    expect(lineup.props).toEqual({ leagueId: LEAGUE_ID, week: "2" });

    // A repeated ?week= is no week at all.
    const repeated = LineupPage({
      params,
      searchParams: Promise.resolve({ week: ["2", "3"] }),
    }) as ReactElement<{
      children: ReactElement<{ children: Promise<ReactElement> }>;
    }>;
    expect((await repeated.props.children.props.children).props).toEqual({
      leagueId: LEAGUE_ID,
      week: undefined,
    });
    render(<LineupSkeleton />);
  });

  it("is not found for bad ids and non-members", async () => {
    await expect(Lineup({ leagueId: "nope" })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    mocks.getLeagueForMember.mockResolvedValueOnce(null);
    await expect(Lineup(lineupProps())).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("says when there are no weeks yet", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.loadFantasyWeeks.mockResolvedValueOnce([]);
    mocks.currentOrNextWeek.mockReturnValueOnce(null);
    render(await Lineup(lineupProps()));
    expect(screen.getByText("No fantasy weeks yet")).toBeInTheDocument();
    expect(mocks.getLineup).not.toHaveBeenCalled();
  });

  it("waits for the draft before there's a roster", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    mocks.loadFantasyWeeks.mockResolvedValueOnce([week(1), week(2)]);
    mocks.currentOrNextWeek.mockReturnValueOnce(null);
    mocks.getLineup.mockResolvedValueOnce([]);
    render(await Lineup(lineupProps()));
    // After the season, the last week shows.
    expect(screen.getByText(/Week 2 · Sep 8 – Sep 14/)).toBeInTheDocument();
    expect(screen.getByText(/Your roster fills up at the draft/));
  });

  it("orders starters before the bench and links the league's weeks", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(
      league({ status: "in_season", firstWeek: 2 }),
    );
    mocks.loadFantasyWeeks.mockResolvedValueOnce([week(1), week(2), week(3)]);
    const player = (
      name: string,
      position: string,
      slot: string,
      game: unknown = null,
    ) => ({
      athleteId: name,
      name,
      position,
      slot,
      school: null,
      game,
      locked: false,
      points: null,
    });
    mocks.getLineup.mockResolvedValueOnce([
      player("Zed", "RB", "BENCH"),
      player("Amy", "WR", "BENCH", {
        opponent: "Idaho",
        home: false,
        kickoffAt: null,
      }),
      player("Kim", "QB", "QB", {
        opponent: "Montana",
        home: true,
        kickoffAt: new Date("2026-09-19T23:00:00Z"),
      }),
    ]);
    render(await Lineup(lineupProps("2")));
    const links = screen.getAllByRole("link", { name: /^\d$/ });
    expect(links.map((link) => link.textContent)).toEqual(["2", "3"]);
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[1]).not.toHaveAttribute("aria-current");
    const rows = within(screen.getByTestId("lineup")).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      "QB Kim [QB,BENCH] vs Montana · Sat 7:00 PM ET",
      "BENCH Amy [WR,FLEX,BENCH] at Idaho · Time TBA",
      "BENCH Zed [RB,FLEX,BENCH] No game",
    ]);
    expect(screen.getByTestId("lineup")).toHaveAttribute(
      "data-editable",
      "false",
    );
  });

  it("lets a week still in play be edited", async () => {
    mocks.getLeagueForMember.mockResolvedValueOnce(league());
    const future = {
      ...week(1),
      endsAt: new Date(Date.now() + 86_400_000),
    };
    mocks.loadFantasyWeeks.mockResolvedValueOnce([future]);
    mocks.currentOrNextWeek.mockReturnValueOnce(future);
    mocks.getLineup.mockResolvedValueOnce([
      {
        athleteId: "a",
        name: "Kim",
        position: "QB",
        slot: "QB",
        school: "Montana",
        game: null,
        locked: false,
        points: 3,
      },
    ]);
    render(await Lineup(lineupProps("9")));
    expect(screen.getByTestId("lineup")).toHaveAttribute(
      "data-editable",
      "true",
    );
  });
});
