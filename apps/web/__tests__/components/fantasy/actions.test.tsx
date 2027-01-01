import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  scheduleDraftAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/features/fantasy/fantasy-draft-actions", () => ({
  scheduleDraftAction: mocks.scheduleDraftAction,
}));
vi.mock("@/features/fantasy/fantasy-actions", () => ({}));

import {
  ActionForm,
  DraftClock,
  ScheduleDraftForm,
} from "@/features/fantasy/components/actions";

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("action form", () => {
  it("sends its hidden fields and controls, then shows the result", async () => {
    const action = vi.fn(async (_state: unknown, _data: FormData) => ({
      status: "saved" as const,
      message: "Added.",
    }));
    render(
      <ActionForm
        action={action}
        fields={{ leagueId: "l1", addAthleteId: "a1" }}
        label="Add"
        pendingLabel="Adding…"
      >
        <select name="dropAthleteId" aria-label="Drop" defaultValue="d1">
          <option value="d1">Drop one</option>
        </select>
      </ActionForm>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Added.")).toBeInTheDocument();
    const sent = action.mock.calls[0]![1];
    expect(Object.fromEntries(sent)).toEqual({
      leagueId: "l1",
      addAthleteId: "a1",
      dropAthleteId: "d1",
    });
  });

  it("can be disabled", () => {
    render(
      <ActionForm
        action={vi.fn()}
        fields={{}}
        label="Draft"
        pendingLabel="Drafting…"
        disabled
      />,
    );
    expect(screen.getByRole("button", { name: "Draft" })).toBeDisabled();
  });
});

describe("draft clock", () => {
  const props = {
    leagueId: "l1",
    currentPick: 5,
    deadline: "2027-08-29T23:01:30.000Z",
    startsAt: "2027-08-29T23:00:00.000Z",
  };

  it("counts down the pick and refreshes when a pick lands", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2027-08-29T23:00:05.000Z"));
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: "live", currentPick: 5 }),
      })
      .mockResolvedValueOnce({ ok: false })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ status: "live", currentPick: 6 }),
      });
    vi.stubGlobal("fetch", fetch);
    const { unmount } = render(<DraftClock {...props} status="live" />);
    expect(screen.getByText("1:25")).toBeInTheDocument();
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
    }
    expect(fetch).toHaveBeenCalledWith("/api/fantasy/drafts/l1", {
      cache: "no-store",
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText("1:13")).toBeInTheDocument();
    unmount();
  });

  it("counts down to the start, and never below zero", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2027-08-29T23:30:00.000Z"));
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "live", currentPick: 1 }),
    });
    vi.stubGlobal("fetch", fetch);
    render(<DraftClock {...props} status="scheduled" currentPick={1} />);
    expect(screen.getByText("0:00")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15000);
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows a blank clock with no time, and stops when the draft is done", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { rerender } = render(
      <DraftClock {...props} status="scheduled" startsAt={null} />,
    );
    expect(screen.getByText("–:––")).toBeInTheDocument();
    rerender(<DraftClock {...props} status="complete" />);
    expect(screen.getByText("Done")).toBeInTheDocument();
  });
});

describe("schedule draft form", () => {
  it("sends the chosen local time as an instant", async () => {
    mocks.scheduleDraftAction.mockResolvedValue({
      status: "saved",
      message: "Draft time saved.",
    });
    render(<ScheduleDraftForm leagueId="l1" startsAt={null} />);
    const input = screen.getByLabelText("Draft time");
    await userEvent.type(input, "2027-08-29T19:00");
    await userEvent.click(
      screen.getByRole("button", { name: "Set draft time" }),
    );
    expect(await screen.findByText("Draft time saved.")).toBeInTheDocument();
    const sent = mocks.scheduleDraftAction.mock.calls[0]![1] as FormData;
    expect(sent.get("startsAt")).toBe(
      new Date("2027-08-29T19:00").toISOString(),
    );
    expect(sent.get("startNow")).toBeNull();
  });

  it("starts now, and clears the time when the field is emptied", async () => {
    mocks.scheduleDraftAction.mockResolvedValue({
      status: "saved",
      message: "The draft is live.",
    });
    render(
      <ScheduleDraftForm leagueId="l1" startsAt="2027-08-29T23:00:00.000Z" />,
    );
    const input = screen.getByLabelText("Draft time");
    await userEvent.type(input, "2027-08-29T19:00");
    await userEvent.clear(input);
    await userEvent.click(screen.getByRole("button", { name: "Start now" }));
    await waitFor(() => expect(mocks.scheduleDraftAction).toHaveBeenCalled());
    const sent = mocks.scheduleDraftAction.mock.calls[0]![1] as FormData;
    expect(sent.get("startNow")).toBe("true");
    expect(sent.get("startsAt")).toBe("");
  });
});
