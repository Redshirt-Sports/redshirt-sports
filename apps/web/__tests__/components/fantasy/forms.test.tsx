import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const actions = vi.hoisted(() => ({
  createLeagueAction: vi.fn(),
  joinLeagueAction: vi.fn(),
  lockLeagueAction: vi.fn(),
  saveLineupAction: vi.fn(),
}));

vi.mock("@/features/fantasy/fantasy-actions", () => actions);

import {
  CreateLeagueForm,
  JoinLeagueForm,
  LineupForm,
  type LineupRow,
  LockLeagueForm,
} from "@/features/fantasy/components/forms";

/** Holds an action open so the pending label shows, then settles it. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

afterEach(() => vi.clearAllMocks());

describe("create league form", () => {
  it("defaults to ten teams, half PPR and a four-team playoff", () => {
    render(<CreateLeagueForm />);
    expect(screen.getByLabelText("Teams")).toHaveValue("10");
    expect(screen.getByLabelText("Scoring")).toHaveValue("half-ppr");
    expect(screen.getByLabelText("Playoffs")).toHaveValue("4");
    expect(screen.getAllByRole("option", { name: /^\d+$/ })).toHaveLength(11);
  });

  it("shows progress, then the error, and focuses it", async () => {
    const pending = deferred<unknown>();
    actions.createLeagueAction.mockReturnValueOnce(pending.promise);
    render(<CreateLeagueForm />);
    await userEvent.type(screen.getByLabelText("League name"), "Big Sky");
    await userEvent.type(screen.getByLabelText("Your team name"), "Hawks");
    await userEvent.click(
      screen.getByRole("button", { name: "Create league" }),
    );
    expect(
      await screen.findByRole("button", { name: "Creating…" }),
    ).toBeDisabled();
    pending.resolve({ status: "error", message: "No season yet." });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("No season yet.");
    await waitFor(() => expect(alert).toHaveFocus());
    const sent = actions.createLeagueAction.mock.calls[0]![1] as FormData;
    expect(sent.get("name")).toBe("Big Sky");
    expect(sent.get("teamCount")).toBe("10");
  });
});

describe("join league form", () => {
  it("sends the code and team name", async () => {
    const pending = deferred<unknown>();
    actions.joinLeagueAction.mockReturnValueOnce(pending.promise);
    render(<JoinLeagueForm />);
    await userEvent.type(screen.getByLabelText("Invite code"), "abcd2345");
    await userEvent.type(screen.getByLabelText("Your team name"), "Bison");
    await userEvent.click(screen.getByRole("button", { name: "Join league" }));
    expect(
      await screen.findByRole("button", { name: "Joining…" }),
    ).toBeDisabled();
    pending.resolve({ status: "error", message: "This league is full." });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This league is full.",
    );
    const sent = actions.joinLeagueAction.mock.calls[0]![1] as FormData;
    expect(sent.get("inviteCode")).toBe("abcd2345");
  });
});

describe("lock league form", () => {
  it("waits for four teams", () => {
    render(<LockLeagueForm leagueId="league-1" disabled />);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("locks and reports the season", async () => {
    const pending = deferred<unknown>();
    actions.lockLeagueAction.mockReturnValueOnce(pending.promise);
    render(<LockLeagueForm leagueId="league-1" disabled={false} />);
    await userEvent.click(screen.getByRole("button"));
    expect(
      await screen.findByRole("button", { name: "Locking…" }),
    ).toBeDisabled();
    pending.resolve({ status: "saved", message: "Locked." });
    expect(
      await screen.findByText("Locked.", { selector: "[role=status]" }),
    ).toBeInTheDocument();
    const sent = actions.lockLeagueAction.mock.calls[0]![1] as FormData;
    expect(sent.get("leagueId")).toBe("league-1");
  });
});

const rows: LineupRow[] = [
  {
    athleteId: "qb",
    name: "Pat Passer",
    position: "QB",
    school: "Montana",
    schoolLogo: "image-e56c0815cd0bf33b014aad8fa5ea13fd3b15cd97-200x200-svg",
    schoolLogoDark: null,
    slot: "QB",
    slots: ["QB", "BENCH"],
    matchup: "vs Idaho",
    locked: true,
    points: 21.5,
  },
  {
    athleteId: "rb",
    name: "Ron Runner",
    position: "RB",
    school: null,
    schoolLogo: null,
    schoolLogoDark: null,
    slot: "BENCH",
    slots: ["RB", "FLEX", "BENCH"],
    matchup: "No game",
    locked: false,
    points: null,
  },
];

describe("lineup form", () => {
  it("keeps locked players in place and lets the rest move", async () => {
    const pending = deferred<unknown>();
    actions.saveLineupAction.mockReturnValueOnce(pending.promise);
    render(
      <LineupForm
        teamId="team-1"
        fantasyWeekId="week-1"
        rows={rows}
        editable
      />,
    );
    expect(screen.getByLabelText("Slot for Pat Passer")).toBeDisabled();
    expect(screen.getByText("vs Idaho · locked")).toBeInTheDocument();
    expect(screen.getByText("QB · Montana")).toBeInTheDocument();
    expect(screen.getByText("21.5")).toBeInTheDocument();
    expect(screen.getByText("–")).toBeInTheDocument();
    expect(screen.getAllByRole("option", { name: "Bench" })).toHaveLength(2);

    await userEvent.selectOptions(
      screen.getByLabelText("Slot for Ron Runner"),
      "FLEX",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save lineup" }));
    expect(
      await screen.findByRole("button", { name: "Saving…" }),
    ).toBeDisabled();
    pending.resolve({ status: "saved", message: "Lineup saved." });
    expect(await screen.findByText("Lineup saved.")).toBeInTheDocument();

    const sent = actions.saveLineupAction.mock.calls[0]![1] as FormData;
    expect(sent.get("slot:qb")).toBe("QB");
    expect(sent.get("slot:rb")).toBe("FLEX");
    expect(sent.get("teamId")).toBe("team-1");
    expect(sent.get("fantasyWeekId")).toBe("week-1");
  });

  it("is read-only for a week that's over", () => {
    render(
      <LineupForm
        teamId="team-1"
        fantasyWeekId="week-1"
        rows={rows}
        editable={false}
      />,
    );
    expect(screen.getByLabelText("Slot for Ron Runner")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save lineup" })).toBeDisabled();
  });
});
