import { act, render, screen } from "@testing-library/react";

import {
  LIVE_POLL_MS,
  LiveMatchup,
} from "@/features/fantasy/components/live-matchup";

const player = (athleteId: string, points: number | null) => ({
  athleteId,
  name: athleteId.toUpperCase(),
  position: "QB" as const,
  school: null,
  schoolLogo: null,
  schoolLogoDark: null,
  slot: "QB" as const,
  points,
});

const side = (name: string, starters: ReturnType<typeof player>[]) => ({
  teamId: `team-${name}`,
  name,
  seed: null,
  points: starters.reduce((sum, row) => sum + (row.points ?? 0), 0),
  starters,
});

const HOME = side("Hawks", [player("a", 10), player("b", null)]);
const AWAY = side("Bison", [player("c", 12)]);
const URL = "/api/fantasy-live/w1/ppr";

const totals = () =>
  screen
    .getAllByRole("heading", { level: 2 })
    .map((heading) => heading.nextElementSibling!.textContent);

let fetchMock: ReturnType<typeof vi.fn>;
let visibility: DocumentVisibilityState;

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility,
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const respond = (points: Record<string, number>, ok = true) =>
  fetchMock.mockResolvedValueOnce({
    ok,
    json: async () => ({ at: "2026-09-19T20:42:00Z", points }),
  });

async function tick() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(LIVE_POLL_MS);
  });
}

describe("LiveMatchup", () => {
  it("shows the server's points and never polls a finished week", async () => {
    render(
      <LiveMatchup home={HOME} away={AWAY} isPlayoff={false} live={null} />,
    );
    expect(totals()).toEqual(["10.0", "12.0"]);
    expect(screen.queryByText(/^Live/)).toBeNull();
    await tick();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("polls the shared file and adds up new points", async () => {
    render(
      <LiveMatchup
        home={HOME}
        away={AWAY}
        isPlayoff={false}
        live={{ url: URL }}
      />,
    );
    expect(screen.getByText("Live · points update every minute")).toBeVisible();
    respond({ a: 14.5, b: 3, c: 12 });
    await tick();
    expect(fetchMock).toHaveBeenCalledWith(URL);
    expect(totals()).toEqual(["17.5", "12.0"]);
    expect(screen.getByText(/^Live · updated \d/)).toBeInTheDocument();
    // The trailing side is muted, so the leader reads at a glance.
    const [home, away] = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.nextElementSibling!);
    expect(home!.className).not.toContain("muted");
    expect(away!.className).toContain("muted");
  });

  it("keeps the last points through a failed or refused poll", async () => {
    render(
      <LiveMatchup
        home={HOME}
        away={AWAY}
        isPlayoff={false}
        live={{ url: URL }}
      />,
    );
    respond({ a: 20 });
    await tick();
    expect(totals()).toEqual(["20.0", "12.0"]);
    respond({ a: 99 }, false);
    await tick();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await tick();
    expect(totals()).toEqual(["20.0", "12.0"]);
  });

  it("waits while the tab is hidden and catches up when it's back", async () => {
    render(
      <LiveMatchup
        home={HOME}
        away={AWAY}
        isPlayoff={false}
        live={{ url: URL }}
      />,
    );
    visibility = "hidden";
    await tick();
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(fetchMock).not.toHaveBeenCalled();
    visibility = "visible";
    respond({ c: 30 });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(totals()).toEqual(["10.0", "30.0"]);
  });

  it("ignores a response that lands after it's gone", async () => {
    let resolve: (value: unknown) => void = () => {};
    fetchMock.mockReturnValueOnce(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { unmount } = render(
      <LiveMatchup
        home={HOME}
        away={AWAY}
        isPlayoff={false}
        live={{ url: URL }}
      />,
    );
    await tick();
    unmount();
    await act(async () => {
      resolve({ ok: true, json: async () => ({ at: "x", points: {} }) });
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("explains a bye", () => {
    const { unmount } = render(
      <LiveMatchup home={HOME} away={null} isPlayoff live={null} />,
    );
    expect(screen.getByText("A first-round bye.")).toBeInTheDocument();
    unmount();
    render(
      <LiveMatchup home={HOME} away={null} isPlayoff={false} live={null} />,
    );
    expect(screen.getByText("A bye week: no opponent.")).toBeInTheDocument();
  });
});
