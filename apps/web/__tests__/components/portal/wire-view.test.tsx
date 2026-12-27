import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { accessibilityIssues } from "@/__tests__/helpers/axe";
import {
  fakeTrackerFetch,
  fakeWirePage,
  wireData,
  wireRow,
} from "@/__tests__/helpers/portal-wire";
import type { TrackerKind } from "@/features/portal/components/wire-format";
import { WireView } from "@/features/portal/components/wire-view";

const scope = {
  kind: "transfer" as const,
  sport: "football",
  sports: [{ slug: "football", label: "Football" }],
  year: 2026,
  years: [2026],
  currentYear: 2026,
};

/** `count` players, one entered row each, newest first. */
const many = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    wireRow({
      eventId: 1000 + count - index,
      recruitmentId: 1000 + count - index,
      lastName: `Player${1000 + count - index}`,
    }),
  );

/** A tracker JSON that fails. */
function failingFetch() {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: false,
    status: 500,
    json: async () => ({}),
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/**
 * Render the view the way the page does, its first page from the server,
 * with a fake tracker JSON behind it holding the same players (unless a test
 * stubbed `fetch` already). Returns the fetch mock.
 */
function renderWire(
  data: ReturnType<typeof wireData>,
  {
    sport = "football",
    kind = scope.kind as TrackerKind,
    year = scope.year,
  }: { sport?: string; kind?: TrackerKind; year?: number } = {},
) {
  const fetchMock = vi.isMockFunction(globalThis.fetch)
    ? globalThis.fetch
    : fakeTrackerFetch(data.rows);
  vi.stubGlobal("fetch", fetchMock);
  render(
    <WireView
      initial={fakeWirePage(data.rows)}
      jsonUrl="/api/x"
      schoolsUrl="/api/x/schools"
      scope={{ ...scope, sport, kind, year }}
    />,
  );
  return fetchMock as ReturnType<typeof fakeTrackerFetch>;
}

const rows = () =>
  screen
    .queryAllByRole("listitem")
    .filter((item) => item.querySelector("img[src$='player-avatar.svg']"));

/** The desktop sidebar's filters. The phone drawer's are only there while it's open. */
const sidebar = () =>
  within(screen.getByRole("complementary", { name: "Filters" }));

/** Picks positions by name in the sidebar's combobox, then closes it. */
async function togglePositions(
  user: ReturnType<typeof userEvent.setup>,
  ...names: string[]
) {
  await user.click(screen.getByRole("button", { name: /^Positions: / }));
  for (const name of names) {
    await user.click(
      await screen.findByRole("option", { name: new RegExp(name) }),
    );
  }
  await user.keyboard("{Escape}");
}

async function pick(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  option: string | RegExp,
) {
  // Sort exists twice (desktop row and phone row); the first will do.
  await user.click(screen.getAllByRole("combobox", { name: label })[0]!);
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("WireView", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/college/football/transfer-portal");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the scoreboard and a row per player", async () => {
    const data = wireData([
      wireRow({
        eventId: 4,
        recruitmentId: 1,
        type: "committed",
        status: "committed",
        schoolId: "boise",
        destination: { schoolId: "boise" },
        position: "QB",
        classAtEntry: "RS-SO",
        heightIn: 74,
        weightLb: 205,
        isGradTransfer: true,
        highSchoolName: "Sentinel",
        hometownCity: "Missoula",
        hometownState: "MT",
      }),
      wireRow({ eventId: 3, recruitmentId: 1, status: "committed" }),
      wireRow({
        eventId: 2,
        recruitmentId: 2,
        lastName: "Hill",
        type: "withdrew",
        status: "withdrawn",
        origin: { schoolName: "Carroll College" },
      }),
      wireRow({ eventId: 1, recruitmentId: 3, lastName: "Still" }),
    ]);
    const fetchMock = renderWire(data);
    expect(await accessibilityIssues(document.body)).toEqual([]);

    const board = within(screen.getByRole("region", { name: /so far/ }));
    const tally = (label: string) =>
      board.getByText(label).closest("div")!.querySelector("dd");
    expect(tally("Entered")).toHaveTextContent("3");
    expect(tally("Committed")).toHaveTextContent("133%");
    expect(tally("Still in portal")).toHaveTextContent("133%");
    expect(tally("Withdrawn")).toHaveTextContent("133%");
    // Nobody has only announced, so there's no Announced tally.
    expect(board.queryByText("Announced")).toBeNull();

    expect(screen.getByText("Showing 3 of 3")).toBeInTheDocument();

    const [committed, withdrew, still] = rows();
    expect(within(committed!).getByText("Jalen Brooks")).toBeInTheDocument();
    expect(
      within(committed!).getByText("Sentinel (Missoula, MT)"),
    ).toBeInTheDocument();
    expect(within(committed!).getByText(`6'2" / 205`)).toBeInTheDocument();
    expect(within(committed!).getByText("R-So")).toBeInTheDocument();
    expect(within(committed!).queryByText(/yrs? left/)).toBeNull();
    expect(within(committed!).getByText("Committed")).toBeInTheDocument();
    // Grad transfers get a cap after the name, explained on hover and focus.
    const cap = within(committed!).getByRole("img", {
      name: "Grad transfer: earned a degree before transferring",
    });
    await userEvent.setup().hover(cap);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Grad transfer: earned a degree before transferring",
    );
    expect(
      within(withdrew!).queryByRole("img", { name: /Grad transfer/ }),
    ).toBeNull();
    // The legend explains the cap, the faded tile, and the question mark.
    const legend = within(screen.getByRole("list", { name: "Legend" }));
    expect(legend.getByText("Grad transfer")).toBeInTheDocument();
    expect(legend.getByText("Undecided")).toBeInTheDocument();
    expect(
      within(committed!).getByText(
        "School path: Montana to Boise State University",
      ),
    ).toBeInTheDocument();

    expect(
      within(withdrew!).getByText("School path: returning to Carroll College"),
    ).toBeInTheDocument();
    expect(within(withdrew!).getByText("Returning")).toBeInTheDocument();

    expect(within(still!).getByTitle("Undecided")).toHaveTextContent("?");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Many simulated clicks in a row: well under a second alone, but it ran past
  // the 5s default on a busy machine.
  it("asks the server for each filtered view, and counts follow the filters", async () => {
    const full = wireData([
      ...many(50),
      wireRow({
        eventId: 1,
        recruitmentId: 1,
        lastName: "Hill",
        position: "WR",
        type: "committed",
        status: "committed",
      }),
    ]);
    const user = userEvent.setup();
    const fetchMock = renderWire(full);
    expect(screen.getByText("Showing 50 of 51")).toBeInTheDocument();

    await togglePositions(user, "Wide Receiver");
    await waitFor(() =>
      expect(screen.getByText("Showing 1 of 1")).toBeInTheDocument(),
    );
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/x?pos=WR", {
      signal: expect.any(AbortSignal),
    });
    expect(window.location.search).toBe("?pos=WR");
    expect(
      screen.getByRole("button", { name: "Remove filter: WR" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: /so far/ }))
        .getByText("Entered")
        .closest("div")!
        .querySelector("dd"),
    ).toHaveTextContent("1");

    // Status is chips with counts.
    expect(
      sidebar().getByRole("button", { name: "Committed 1" }),
    ).toBeInTheDocument();
    await user.click(sidebar().getByRole("button", { name: "Entered 0" }));
    expect(
      screen.getByText("No players match these filters."),
    ).toBeInTheDocument();
    expect(window.location.search).toBe("?status=entered&pos=WR");
    await user.click(
      screen.getByRole("button", { name: "Remove filter: Entered" }),
    );

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.location.search).toBe("");
    // Back to the default view: the server's first page, no request.
    expect(screen.getByText("Showing 50 of 51")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  }, 15_000);

  it("loads more under the list, and keeps the page out of the URL", async () => {
    const user = userEvent.setup();
    const fetchMock = renderWire(wireData(many(120)));
    expect(rows()).toHaveLength(50);

    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() =>
      expect(screen.getByText("Showing 100 of 120")).toBeInTheDocument(),
    );
    expect(fetchMock).toHaveBeenLastCalledWith("/api/x?page=2", {
      signal: expect.any(AbortSignal),
    });
    expect(window.location.search).toBe("");
    expect(
      within(rows()[0]!).getByText("Jalen Player1120"),
    ).toBeInTheDocument();
    expect(
      within(rows()[99]!).getByText("Jalen Player1021"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() =>
      expect(screen.getByText("Showing 120 of 120")).toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();

    // A new sort starts over with one page.
    await pick(user, "Sort", "Name");
    expect(window.location.search).toBe("?sort=name");
    await waitFor(() => expect(rows()).toHaveLength(50));
    expect(
      within(rows()[0]!).getByText("Jalen Player1001"),
    ).toBeInTheDocument();
  });

  it("narrows schools by division, and filters by class and grad transfer", async () => {
    const data = wireData([
      wireRow({
        eventId: 3,
        recruitmentId: 1,
        type: "committed",
        status: "committed",
        schoolId: "boise",
        destination: { schoolId: "boise", subdivisionId: "fbs" },
        classAtEntry: "SO",
        isGradTransfer: true,
      }),
      wireRow({
        eventId: 2,
        recruitmentId: 2,
        lastName: "Hill",
        origin: { schoolName: "Carroll College", divisionId: "naia" },
      }),
    ]);
    const user = userEvent.setup();
    renderWire(data);

    await pick(user, "Divisions", "NAIA");
    expect(rows()).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /^School: / }));
    const list = await screen.findByRole("listbox");
    await user.click(
      within(list).getByRole("option", { name: /Carroll College/ }),
    );
    expect(window.location.search).toBe(
      "?division=naia&school=name%3ACarroll+College",
    );
    expect(
      screen.getByRole("button", { name: "Remove filter: Carroll College" }),
    ).toBeInTheDocument();
    // Removing the division also clears a school picked under it.
    await user.click(
      screen.getByRole("button", { name: "Remove filter: NAIA" }),
    );
    expect(window.location.search).toBe("");

    await user.click(sidebar().getByRole("button", { name: "SO" }));
    await user.click(
      sidebar().getByRole("checkbox", { name: "Grad transfers only" }),
    );
    expect(rows()).toHaveLength(1);
    expect(window.location.search).toBe("?class=SO&grad=1");
    await user.click(screen.getByRole("button", { name: "Remove filter: SO" }));
    await user.click(
      screen.getByRole("button", { name: "Remove filter: Grad transfers" }),
    );
    expect(rows()).toHaveLength(2);
  });

  it("filters by reported eligibility, with each year's count", async () => {
    const data = wireData([
      wireRow({ eventId: 1, recruitmentId: 1, eligibilityYears: 1 }),
      wireRow({ eventId: 2, recruitmentId: 2, eligibilityYears: 2 }),
      wireRow({ eventId: 3, recruitmentId: 3, eligibilityYears: 3 }),
      wireRow({ eventId: 4, recruitmentId: 4, eligibilityYears: 3 }),
      // A medical year: its own choice, not folded into a "4+".
      wireRow({ eventId: 6, recruitmentId: 6, eligibilityYears: 5 }),
      wireRow({ eventId: 5, recruitmentId: 5 }),
    ]);
    const user = userEvent.setup();
    renderWire(data);

    // Each row shows its own count, a medical year's 5 included.
    expect(rows()[0]).toHaveTextContent("1 yr left");
    expect(rows()[4]).toHaveTextContent("5 yrs left");
    expect(rows()[5]).not.toHaveTextContent("left");

    const trigger = sidebar().getByRole("combobox", {
      name: "Eligibility left",
    });
    expect(trigger).toHaveTextContent("All years");
    await user.click(trigger);
    const list = within(await screen.findByRole("listbox"));
    // Only the years someone reported: no 4, no 0.
    expect(
      list.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["1 yr left1", "2 yrs left1", "3 yrs left2", "5 yrs left1"]);
    expect(screen.getByText(/haven't reported/)).toHaveTextContent(
      "1 haven't reported",
    );
    // Several at once: the list stays open as each toggles.
    await user.click(list.getByRole("option", { name: /^3 yrs left/ }));
    await user.click(list.getByRole("option", { name: /^5 yrs left/ }));
    expect(window.location.search).toBe("?elig=3&elig=5");
    await waitFor(() => expect(rows()).toHaveLength(3));
    await user.keyboard("{Escape}");
    expect(trigger).toHaveTextContent("3, 5 yrs");

    // Where the years come from: a tip beside the name, opened by a press so
    // a tap shows it too.
    await user.click(
      sidebar().getByRole("button", { name: "Where eligibility comes from" }),
    );
    expect(
      await screen.findByText(/Not verified with the NCAA/),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Remove filter: 3 yrs left" }),
    );
    await waitFor(() => expect(rows()).toHaveLength(1));
    await user.click(
      screen.getByRole("button", { name: "Remove filter: 5 yrs left" }),
    );
    await waitFor(() => expect(rows()).toHaveLength(6));
    expect(window.location.search).toBe("");
  });

  it("puts eligibility in the drawer as a grid with each year's count", async () => {
    const data = wireData([
      wireRow({ eventId: 1, recruitmentId: 1, eligibilityYears: 2 }),
      wireRow({ eventId: 2, recruitmentId: 2, eligibilityYears: 3 }),
      wireRow({ eventId: 3, recruitmentId: 3 }),
    ]);
    const user = userEvent.setup();
    renderWire(data);
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = within(await screen.findByRole("dialog"));
    await user.click(sheet.getByRole("button", { name: /^Eligibility left/ }));
    expect(sheet.getByText(/Not verified with the NCAA/)).toBeInTheDocument();
    expect(sheet.getByText(/haven't reported/)).toHaveTextContent(
      "1 haven't reported",
    );
    // Picked out of order, kept in order.
    await user.click(
      sheet.getByRole("button", { name: "3 yrs left: 1 player" }),
    );
    await user.click(
      sheet.getByRole("button", { name: "2 yrs left: 1 player" }),
    );
    expect(window.location.search).toBe("?elig=2&elig=3");
    await user.click(sheet.getByRole("button", { name: "Done" }));
    expect(
      sheet.getByRole("button", { name: /^Eligibility left/ }),
    ).toHaveTextContent("2, 3 yrs");
  });

  it("shows an enrolled player without a day: nobody reports one", async () => {
    renderWire(
      wireData([
        wireRow({ eventId: 8, recruitmentId: 8, lastName: "Pending" }),
        wireRow({
          eventId: 9,
          recruitmentId: 9,
          lastName: "Rostered",
          type: "enrolled",
          status: "enrolled",
          schoolId: "boise",
          destination: { schoolId: "boise" },
        }),
      ]),
    );
    const row = (name: string) =>
      rows().find((item) => within(item).queryByText(name, { exact: false }))!;
    expect(within(row("Pending")).getByText("Jan 5, 2026")).toBeInTheDocument();
    expect(within(row("Rostered")).queryByText(/Jan 5/)).toBeNull();
  });

  it("searches players and schools", async () => {
    const data = wireData([
      wireRow({ eventId: 2, recruitmentId: 2, lastName: "Hill" }),
      wireRow({ eventId: 1, recruitmentId: 1 }),
    ]);
    const user = userEvent.setup();
    renderWire(data);
    await user.type(screen.getByLabelText("Search player or school"), "hill");
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(
      screen.getByRole("button", { name: "Remove filter: “hill”" }),
    ).toBeInTheDocument();
  });

  it("skips players it already shows when new ones push the list down", async () => {
    const data = wireData(many(60));
    const user = userEvent.setup();
    renderWire(data);
    // Two players published after the first page loaded.
    data.rows.unshift(
      wireRow({ eventId: 5001, recruitmentId: 5001, lastName: "New1" }),
      wireRow({ eventId: 5000, recruitmentId: 5000, lastName: "New2" }),
    );
    await user.click(screen.getByRole("button", { name: "Load more" }));
    // Page 2 now starts with the two players that were 49th and 50th.
    await waitFor(() =>
      expect(screen.getByText("Showing 60 of 62")).toBeInTheDocument(),
    );
    expect(rows()).toHaveLength(60);
    expect(screen.queryByText("Jalen New1")).toBeNull();
  });

  it("keeps the list up when a filtered view won't load", async () => {
    failingFetch();
    const user = userEvent.setup();
    renderWire(wireData(many(60)));
    await pick(user, "Sort", "Name");
    await waitFor(() =>
      expect(
        screen.getByText("Couldn't load these players."),
      ).toBeInTheDocument(),
    );
    expect(rows()).toHaveLength(50);

    // The same view, asked for again.
    vi.mocked(fetch).mockClear();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it("keeps the list up when more won't load", async () => {
    const user = userEvent.setup();
    renderWire(wireData(many(60)));
    failingFetch();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() =>
      expect(
        screen.getByText(
          "Couldn't load more players. Press Load more to try again.",
        ),
      ).toBeInTheDocument(),
    );
    expect(rows()).toHaveLength(50);
    expect(screen.getByRole("button", { name: "Load more" })).toBeEnabled();
  });

  it("drops an old page number from a shared link", async () => {
    window.history.replaceState(null, "", "/?pos=QB&page=4");
    const fetchMock = renderWire(wireData(many(60)));
    await waitFor(() => expect(window.location.search).toBe("?pos=QB"));
    expect(fetchMock).toHaveBeenCalledWith("/api/x?pos=QB", {
      signal: expect.any(AbortSignal),
    });
  });

  it("waits for typing to pause before searching, and only asks once", async () => {
    const user = userEvent.setup();
    const fetchMock = renderWire(
      wireData([
        wireRow({ eventId: 2, recruitmentId: 2, lastName: "Hill" }),
        wireRow({ eventId: 1, recruitmentId: 1 }),
      ]),
    );
    await user.type(screen.getByLabelText("Search player or school"), "hill");
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/x?q=hill", {
      signal: expect.any(AbortSignal),
    });
  });

  it("applies a shared link's filters without wiping them first", async () => {
    window.history.replaceState(null, "", "/x?division=fbs&status=committed");
    const data = wireData([
      wireRow({
        eventId: 2,
        recruitmentId: 2,
        status: "committed",
        destination: { schoolId: "boise", subdivisionId: "fbs" },
      }),
      wireRow({ eventId: 1, recruitmentId: 1 }),
    ]);
    renderWire(data);
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(window.location.search).toBe("?status=committed&division=fbs");
    expect(
      screen.getByRole("combobox", { name: "Divisions" }),
    ).toHaveTextContent("FBS");
  });

  it("puts every filter in a drawer on phones, long lists in its place", async () => {
    const data = wireData([
      wireRow({ eventId: 2, recruitmentId: 2, position: "WR" }),
      wireRow({
        eventId: 1,
        recruitmentId: 1,
        lastName: "Hill",
        position: "QB",
        origin: { schoolName: "Carroll College", divisionId: "naia" },
      }),
    ]);
    const user = userEvent.setup();
    renderWire(data);
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByText("2 players match")).toBeInTheDocument();
    // Nothing to clear yet.
    expect(sheet.queryByRole("button", { name: "Clear filters" })).toBeNull();

    // Positions are a compact grid of codes; several toggle on at once.
    await user.click(sheet.getByRole("button", { name: /^Position/ }));
    expect(
      sheet.getByRole("heading", { name: "Position" }),
    ).toBeInTheDocument();
    expect(
      sheet.getByRole("button", { name: "Back to filters" }),
    ).toHaveFocus();
    expect(sheet.queryByRole("searchbox")).toBeNull();
    await user.click(sheet.getByRole("button", { name: /Wide Receiver/ }));
    await user.click(sheet.getByRole("button", { name: /Quarterback/ }));
    expect(window.location.search).toBe("?pos=QB&pos=WR");
    await waitFor(() =>
      expect(sheet.getByText("2 players match")).toBeInTheDocument(),
    );
    await user.click(sheet.getByRole("button", { name: /Quarterback/ }));
    expect(
      sheet.getByRole("button", { name: /Wide Receiver/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(sheet.getByRole("button", { name: "Clear position" }));
    expect(window.location.search).toBe("");
    expect(sheet.queryByRole("button", { name: "Clear position" })).toBeNull();
    await user.click(sheet.getByRole("button", { name: /Wide Receiver/ }));
    await waitFor(() =>
      expect(sheet.getByText("1 player match")).toBeInTheDocument(),
    );
    await user.click(sheet.getByRole("button", { name: "Done" }));
    expect(
      sheet.getByRole("button", { name: "Position WR" }),
    ).toBeInTheDocument();

    // Back without picking returns focus to the row it came from.
    await user.click(sheet.getByRole("button", { name: /^Division/ }));
    expect(sheet.queryByRole("searchbox")).toBeNull();
    await user.click(sheet.getByRole("button", { name: "Back to filters" }));
    expect(sheet.getByRole("button", { name: /^Division/ })).toHaveFocus();

    // The short filters stay chips; tapping a pick again clears it.
    await user.click(sheet.getByRole("button", { name: "Entered 1" }));
    expect(window.location.search).toBe("?status=entered&pos=WR");
    await user.click(sheet.getByRole("button", { name: "Entered 1" }));
    await user.click(
      sheet.getByRole("checkbox", { name: "Grad transfers only" }),
    );
    expect(
      // The open drawer hides the page from the accessibility tree.
      screen.getByRole("button", { name: "Filters · 2", hidden: true }),
    ).toBeInTheDocument();

    await user.click(sheet.getByRole("button", { name: "Clear filters" }));
    expect(window.location.search).toBe("");
    await user.click(sheet.getByRole("button", { name: "Show 2 players" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // Opening again starts on the filters, even after closing inside a list.
    await user.click(screen.getByRole("button", { name: "Filters" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: /^Division/,
      }),
    );
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const again = within(await screen.findByRole("dialog"));
    expect(again.getByRole("heading", { name: "Filters" })).toBeInTheDocument();

    // Picking a division clears a school picked under another.
    await user.click(again.getByRole("button", { name: /^Division/ }));
    await user.click(again.getByRole("button", { name: "NAIA" }));
    expect(window.location.search).toBe("?division=naia");
    expect(
      again.getByRole("button", { name: "Division NAIA" }),
    ).toBeInTheDocument();
    await user.click(again.getByRole("button", { name: /^Division/ }));
    await user.click(again.getByRole("button", { name: "All divisions" }));
    expect(window.location.search).toBe("");
  }, 15_000);

  it("lists a small sport's positions in the drawer without headings", async () => {
    const user = userEvent.setup();
    renderWire(wireData([wireRow({ position: "PG" })]), {
      sport: "mens-basketball",
    });
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = within(await screen.findByRole("dialog"));
    await user.click(sheet.getByRole("button", { name: /^Position/ }));
    expect(
      sheet.getByRole("button", { name: "PG, Point Guard" }),
    ).toBeInTheDocument();
    // Only the drawer's title: no group headings.
    expect(sheet.getAllByRole("heading")).toHaveLength(1);
  });

  it("loads the drawer's school list, and offers to try again", async () => {
    // Enough schools for a search box.
    const data = wireData(
      Array.from({ length: 11 }, (_, index) =>
        wireRow({
          eventId: index + 1,
          recruitmentId: index + 1,
          origin: { schoolName: index ? `School ${index}` : "Carroll College" },
        }),
      ),
    );
    const fake = fakeTrackerFetch(data.rows);
    let release: () => void = () => {};
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (!url.endsWith("/schools")) return fake(url);
        calls += 1;
        if (calls === 1)
          return { ok: false, status: 500, json: async () => ({}) };
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return fake(url);
      }),
    );
    const user = userEvent.setup();
    renderWire(data);
    await user.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = within(await screen.findByRole("dialog"));
    await user.click(sheet.getByRole("button", { name: /^School/ }));
    expect(await sheet.findByRole("alert")).toHaveTextContent(
      "Couldn't load this list.",
    );
    await user.click(sheet.getByRole("button", { name: "Try again" }));
    expect(sheet.getByRole("status")).toHaveTextContent("Loading…");
    release();
    await sheet.findByRole("button", { name: /Carroll College/ });
    await user.type(sheet.getByRole("searchbox"), "zz");
    expect(sheet.getByText("No school found.")).toBeInTheDocument();
    await user.clear(sheet.getByRole("searchbox"));
    await user.type(sheet.getByRole("searchbox"), "carr");
    await user.click(sheet.getByRole("button", { name: /Carroll College/ }));
    expect(window.location.search).toBe("?school=name%3ACarroll+College");
    expect(
      sheet.getByRole("button", { name: "School Carroll College" }),
    ).toBeInTheDocument();
  });

  it("names a shared link's picks in the drawer before their lists load", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/schools")) return new Promise(() => {});
        return {
          ok: true,
          status: 200,
          json: async () => fakeWirePage(wireData([wireRow()]).rows),
        };
      }),
    );
    window.history.replaceState(null, "", "/x?division=nope&school=nowhere");
    const user = userEvent.setup();
    renderWire(wireData([wireRow()]));
    await waitFor(() =>
      expect(window.location.search).toBe("?division=nope&school=nowhere"),
    );
    await user.click(screen.getByRole("button", { name: /^Filters/ }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(
      sheet.getByRole("button", { name: "Division nope" }),
    ).toBeInTheDocument();
    expect(
      sheet.getByRole("button", { name: "School Selected school" }),
    ).toBeInTheDocument();
    window.history.replaceState(null, "", "/x");
  });

  it("reads when a player's facts or school are missing", () => {
    const data = wireData([
      wireRow({ eventId: 3, recruitmentId: 3, origin: {} }),
      wireRow({
        eventId: 2,
        recruitmentId: 2,
        origin: { divisionId: "d1" },
        type: "withdrew",
        status: "withdrawn",
      }),
      wireRow({ eventId: 1, recruitmentId: 1 }),
    ]);
    renderWire(data);
    const [none, levelOnly] = rows();
    expect(
      within(none!).getByText("School path: unknown to undecided"),
    ).toBeInTheDocument();
    expect(
      within(levelOnly!).getByText("School path: returning to their school"),
    ).toBeInTheDocument();
  });

  // Reader throws away a `div` that's mostly a link, and has no use for logos.
  it("says a whole row in text Safari's Reader keeps", () => {
    renderWire(wireData([wireRow({ eventId: 1, recruitmentId: 1 })]));
    const [row] = rows();
    const name = within(row!).getAllByRole("link")[0]!;
    expect(name.closest("p")).not.toBeNull();
    expect(name.closest("div")).toBe(row!.closest("div"));
    expect(within(row!).getByText(/^School path: /).tagName).toBe("P");
  });

  it("shows every school a player has been at, oldest first", () => {
    const data = wireData([
      wireRow({
        eventId: 2,
        recruitmentId: 2,
        type: "committed",
        status: "committed",
        path: [{ schoolName: "Carroll College" }, { schoolId: "boise" }],
        destination: { schoolName: "Rocky Mountain" },
      }),
      wireRow({
        eventId: 1,
        recruitmentId: 1,
        type: "withdrew",
        status: "withdrawn",
        path: [{ schoolId: "boise" }, { schoolId: "gone" }, {}],
      }),
    ]);
    renderWire(data);
    const [committed, withdrew] = rows();
    expect(
      within(committed!).getByText(
        "School path: Carroll College to Boise State University to Montana to Rocky Mountain",
      ),
    ).toBeInTheDocument();
    // An earlier school we can't name is left out; one we've lost reads as unknown.
    expect(
      within(withdrew!).getByText(
        "School path: Boise State University to Unknown school to returning to Montana",
      ),
    ).toBeInTheDocument();
  });

  it("names filters from a shared link even when they match nothing", async () => {
    window.history.replaceState(null, "", "/x?division=nope&school=gone");
    const data = wireData([wireRow()]);
    renderWire(data);
    expect(
      await screen.findByRole("button", { name: "Remove filter: nope" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Remove filter: School" }),
    ).toBeInTheDocument();
  });

  it("toggles several positions in the sidebar", async () => {
    const data = wireData([
      wireRow({ eventId: 2, recruitmentId: 2, position: "WR" }),
      wireRow({ eventId: 1, recruitmentId: 1, position: "QB" }),
    ]);
    const user = userEvent.setup();
    renderWire(data);
    const trigger = screen.getByRole("button", { name: /^Positions: / });
    expect(trigger).toHaveTextContent("All positions");

    // Grouped by side of the ball, searched by name as well as code, and the
    // search is ready to type in.
    await user.click(trigger);
    expect(
      await screen.findByRole("group", { name: "Defense" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", { name: "Find a position" }),
      ).toHaveFocus(),
    );
    await user.keyboard("corner");
    expect(screen.getAllByRole("option")).toHaveLength(1);
    await user.keyboard("{Enter}");
    // Backspace in the empty search keeps the pick: no chip shows it there.
    await user.keyboard("{Backspace}");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(window.location.search).toBe("?pos=CB"));
    await waitFor(() => expect(rows()).toHaveLength(0));

    // The trigger names picks in the list's order, then counts the rest.
    await togglePositions(user, "Wide Receiver", "Quarterback", "Tight End");
    await waitFor(() =>
      expect(window.location.search).toBe("?pos=CB&pos=QB&pos=TE&pos=WR"),
    );
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(trigger).toHaveTextContent("QB, WR, TE +1");

    // Each pick is a chip above the list; Clear in the popup drops them all.
    await user.click(screen.getByRole("button", { name: "Remove filter: CB" }));
    await waitFor(() =>
      expect(window.location.search).toBe("?pos=QB&pos=TE&pos=WR"),
    );
    expect(trigger).toHaveTextContent("QB, WR, TE");
    await user.click(trigger);
    expect(await screen.findByText("3 selected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear positions" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(screen.queryByText("3 selected")).toBeNull();
    await user.keyboard("{Escape}");

    // Division stays one pick; All clears it.
    await pick(user, "Divisions", "NAIA");
    expect(window.location.search).toBe("?division=naia");
    await pick(user, "Divisions", "All divisions");
    expect(window.location.search).toBe("");
    expect(window.location.search).toBe("");
  });

  it("counts announced players apart from those who entered", () => {
    const data = wireData([
      wireRow({
        eventId: 2,
        recruitmentId: 2,
        type: "announced",
        status: "announced",
      }),
      wireRow({ eventId: 1, recruitmentId: 1 }),
    ]);
    renderWire(data);
    const board = within(screen.getByRole("region", { name: /so far/ }));
    const tally = (label: string) =>
      board.getByText(label).closest("div")!.querySelector("dd");
    expect(tally("Entered")).toHaveTextContent("1");
    expect(tally("Still in portal")).toHaveTextContent("1100%");
    expect(tally("Announced")).toHaveTextContent("1Not in yet");
  });

  it("says when no one has entered yet", () => {
    renderWire(wireData([]), { sport: "lacrosse" });
    expect(
      screen.getByText("No one has entered the portal yet this cycle."),
    ).toBeInTheDocument();
    expect(screen.getByText("No players")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("loads the school list once, and asks again after a failure", async () => {
    const data = wireData([
      wireRow({ eventId: 2, recruitmentId: 2, lastName: "Hill" }),
      wireRow({
        eventId: 1,
        recruitmentId: 1,
        origin: { schoolName: "Carroll College" },
      }),
    ]);
    const fake = fakeTrackerFetch(data.rows);
    let failed = false;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/schools") && !failed) {
        failed = true;
        return { ok: false, status: 500, json: async () => ({}) };
      }
      return fake(url);
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderWire(data);
    const school = () => screen.getByRole("button", { name: /^School: / });
    await user.click(school());
    await user.keyboard("{Escape}");
    await user.click(school());
    const list = await screen.findByRole("listbox");
    await within(list).findByRole("option", { name: /Carroll College/ });
    await user.keyboard("{Escape}");
    await user.click(school());
    const schoolCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith("/schools"),
    );
    expect(schoolCalls).toHaveLength(2);
  });

  it("names a shared link's school from the page before the list loads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/schools")) return new Promise(() => {});
        return {
          ok: true,
          status: 200,
          json: async () => fakeWirePage(wireData([wireRow()]).rows),
        };
      }),
    );
    window.history.replaceState(null, "", "/x?school=montana");
    renderWire(wireData([wireRow()]));
    expect(
      await screen.findByRole("button", { name: "Remove filter: Montana" }),
    ).toBeInTheDocument();
    window.history.replaceState(null, "", "/x?school=nowhere");
  });

  it("calls a shared link's unknown school just School", async () => {
    window.history.replaceState(null, "", "/x?school=nowhere");
    renderWire(wireData([wireRow()]));
    expect(
      await screen.findByRole("button", { name: "Remove filter: School" }),
    ).toBeInTheDocument();
  });

  it("drops an answer it no longer wants", async () => {
    const pending: Array<(value: unknown) => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((resolve, reject) => {
            pending.push(resolve);
            init.signal.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    );
    const user = userEvent.setup();
    renderWire(wireData(many(60)));
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await pick(user, "Sort", "Name");
    // The first request was cancelled, not failed.
    expect(screen.queryByText(/Couldn't load/)).toBeNull();
    expect(screen.getByText("Loading players…")).toBeInTheDocument();
  });

  describe("recruiting", () => {
    const recruits = () =>
      wireData([
        wireRow({
          eventId: 3,
          recruitmentId: 3,
          firstName: "Kai",
          lastName: "Morgan",
          status: "entered",
          origin: {},
          destination: undefined,
          highSchoolName: "Sentinel",
          classAtEntry: undefined,
        }),
        wireRow({
          eventId: 2,
          recruitmentId: 2,
          firstName: "Ty",
          lastName: "Reed",
          type: "committed",
          status: "committed",
          origin: {},
          destination: { schoolId: "boise" },
          classAtEntry: undefined,
        }),
        wireRow({
          eventId: 1,
          recruitmentId: 1,
          firstName: "Bo",
          lastName: "Lane",
          type: "withdrew",
          status: "withdrawn",
          origin: {},
          destination: undefined,
          classAtEntry: undefined,
        }),
      ]);

    const renderRecruits = (data = recruits()) =>
      renderWire(data, { kind: "high_school", year: 2027 });

    it("speaks recruiting: uncommitted, no grad transfers, no college classes", () => {
      renderRecruits();
      const board = screen.getByRole("region", { name: /so far/ });
      expect(board).toHaveTextContent("Recruits");
      expect(board).toHaveTextContent("Uncommitted");
      expect(board).not.toHaveTextContent("Still in portal");
      expect(screen.queryByText("Grad transfers")).toBeNull();
      expect(sidebar().queryByRole("group", { name: "Class" })).toBeNull();
      expect(
        sidebar().queryByRole("combobox", { name: "Eligibility left" }),
      ).toBeNull();
      expect(screen.queryByText(/Grad transfer/)).toBeNull();
      expect(screen.getByText("Committed to")).toBeInTheDocument();
      expect(
        within(screen.getByRole("list", { name: "Legend" })).getByText(
          "Uncommitted",
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByText(/not every recruit in the class/),
      ).toBeInTheDocument();
    });

    it("shows where each recruit is headed, not a school they're leaving", () => {
      renderRecruits();
      const [kai, ty] = rows();
      expect(kai).toHaveTextContent("Uncommitted");
      expect(
        within(kai!).getByText("Uncommitted", { selector: "p" }),
      ).toBeInTheDocument();
      expect(ty).toHaveTextContent("Committed");
      expect(within(ty!).getByText(/^Committed to /)).toBeInTheDocument();
      expect(screen.queryByText(/School path/)).toBeNull();
      // Stopped being recruited: no school to show.
      const bo = rows()[2]!;
      expect(
        within(bo).getByText("Uncommitted", { selector: "p" }),
      ).toBeInTheDocument();
    });

    it("says so when the class has no recruits yet", () => {
      renderRecruits(wireData([]));
      expect(
        screen.getByText("No recruits in this class yet."),
      ).toBeInTheDocument();
    });
  });
});
