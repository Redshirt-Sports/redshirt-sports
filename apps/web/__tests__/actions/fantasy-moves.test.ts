const mocks = vi.hoisted(() => ({
  protect: vi.fn(),
  refresh: vi.fn(),
  capture: vi.fn(),
  makeDraftPick: vi.fn(),
  moveQueuedAthlete: vi.fn(),
  queueAthlete: vi.fn(),
  scheduleDraft: vi.fn(),
  setAutodraft: vi.fn(),
  unqueueAthlete: vi.fn(),
  addDropAthlete: vi.fn(),
  cancelTrade: vi.fn(),
  cancelWaiverClaim: vi.fn(),
  claimOffWaivers: vi.fn(),
  proposeTrade: vi.fn(),
  respondToTrade: vi.fn(),
}));

vi.mock("@redshirt-sports/auth/server", () => ({
  auth: { protect: mocks.protect },
  currentUser: vi.fn(),
}));
vi.mock("@redshirt-sports/db/queries", () => ({
  createUser: vi.fn(),
  getUserDisplayFields: vi.fn(),
}));
vi.mock("@redshirt-sports/db/fantasy", () => {
  class FantasyError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  const { protect, refresh, capture, ...queries } = mocks;
  return { FantasyError, ...queries };
});
vi.mock("@sentry/nextjs", () => ({ captureException: mocks.capture }));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));

import { FantasyError } from "@redshirt-sports/db/fantasy";

import {
  autodraftAction,
  draftPickAction,
  queueAction,
  scheduleDraftAction,
} from "@/features/fantasy/fantasy-draft-actions";
import { IDLE } from "@/features/fantasy/fantasy-format";
import {
  addDropAction,
  cancelClaimAction,
  cancelTradeAction,
  claimAction,
  proposeTradeAction,
  respondTradeAction,
} from "@/features/fantasy/fantasy-season-actions";

function form(values: Record<string, string | Blob | (string | Blob)[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      data.append(key, item);
    }
  }
  return data;
}

const rule = (message: string) =>
  new (FantasyError as unknown as new (c: string, m: string) => Error)(
    "closed",
    message,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.protect.mockResolvedValue({ userId: "user_1" });
});

describe("draft actions", () => {
  it("schedules the draft, or starts it now", async () => {
    expect(
      await scheduleDraftAction(
        IDLE,
        form({ leagueId: "l1", startsAt: "2027-08-29T23:00:00.000Z" }),
      ),
    ).toEqual({ status: "saved", message: "Draft time saved." });
    expect(mocks.scheduleDraft).toHaveBeenCalledWith({
      leagueId: "l1",
      userId: "user_1",
      startsAt: new Date("2027-08-29T23:00:00.000Z"),
      now: expect.any(Date),
    });
    expect(
      await scheduleDraftAction(
        IDLE,
        form({ leagueId: "l1", startNow: "true" }),
      ),
    ).toEqual({ status: "saved", message: "The draft is live." });
    const [{ startsAt, now }] = mocks.scheduleDraft.mock.calls[1]!;
    expect(startsAt).toBe(now);
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });

  it("needs a real time", async () => {
    expect(
      await scheduleDraftAction(IDLE, form({ leagueId: "l1", startsAt: "" })),
    ).toEqual({ status: "error", message: "Pick a date and time." });
    expect(mocks.scheduleDraft).not.toHaveBeenCalled();
  });

  it("drafts a player", async () => {
    expect(
      await draftPickAction(IDLE, form({ leagueId: "l1", athleteId: "a1" })),
    ).toEqual({ status: "saved", message: "Picked." });
    expect(mocks.makeDraftPick).toHaveBeenCalledWith({
      leagueId: "l1",
      athleteId: "a1",
      userId: "user_1",
      now: expect.any(Date),
    });
  });

  it("explains a pick the rules refuse, and hides other errors", async () => {
    mocks.makeDraftPick.mockRejectedValueOnce(rule("It isn't your pick."));
    expect(
      await draftPickAction(IDLE, form({ leagueId: "l1", athleteId: "a1" })),
    ).toEqual({ status: "error", message: "It isn't your pick." });
    const boom = new Error("db down");
    mocks.makeDraftPick.mockRejectedValueOnce(boom);
    expect(
      (await draftPickAction(IDLE, form({ leagueId: "l1", athleteId: "a1" })))
        .status,
    ).toBe("error");
    expect(mocks.capture).toHaveBeenCalledWith(boom);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("turns autodraft on and off", async () => {
    expect(
      await autodraftAction(IDLE, form({ leagueId: "l1", on: "true" })),
    ).toEqual({ status: "saved", message: "Autodraft is on." });
    expect(
      await autodraftAction(IDLE, form({ leagueId: "l1", on: "false" })),
    ).toEqual({ status: "saved", message: "Autodraft is off." });
    expect(mocks.setAutodraft.mock.calls.map(([input]) => input.on)).toEqual([
      true,
      false,
    ]);
  });

  it("adds, removes and moves queued players", async () => {
    const base = { leagueId: "l1", athleteId: "a1" };
    for (const op of ["add", "remove", "up", "down"]) {
      expect(await queueAction(IDLE, form({ ...base, op }))).toEqual({
        status: "saved",
        message: "Queue updated.",
      });
    }
    const input = { ...base, userId: "user_1" };
    expect(mocks.queueAthlete).toHaveBeenCalledWith(input);
    expect(mocks.unqueueAthlete).toHaveBeenCalledWith(input);
    expect(mocks.moveQueuedAthlete.mock.calls).toEqual([
      [{ ...input, direction: -1 }],
      [{ ...input, direction: 1 }],
    ]);
  });
});

describe("season actions", () => {
  it("adds, drops, or does both", async () => {
    expect(
      await addDropAction(
        IDLE,
        form({ leagueId: "l1", addAthleteId: "a1", dropAthleteId: "" }),
      ),
    ).toEqual({ status: "saved", message: "Added to your team." });
    expect(mocks.addDropAthlete).toHaveBeenLastCalledWith({
      leagueId: "l1",
      userId: "user_1",
      addAthleteId: "a1",
      dropAthleteId: undefined,
      now: expect.any(Date),
    });
    expect(
      await addDropAction(IDLE, form({ leagueId: "l1", dropAthleteId: "a2" })),
    ).toEqual({ status: "saved", message: "Dropped." });
  });

  it("claims a player on waivers and cancels a claim", async () => {
    expect(
      await claimAction(
        IDLE,
        form({ leagueId: "l1", addAthleteId: "a1", dropAthleteId: "a2" }),
      ),
    ).toMatchObject({ status: "saved" });
    expect(mocks.claimOffWaivers).toHaveBeenCalledWith(
      expect.objectContaining({ addAthleteId: "a1", dropAthleteId: "a2" }),
    );
    expect(await cancelClaimAction(IDLE, form({ claimId: "c1" }))).toEqual({
      status: "saved",
      message: "Claim cancelled.",
    });
    expect(mocks.cancelWaiverClaim).toHaveBeenCalledWith({
      claimId: "c1",
      userId: "user_1",
    });
  });

  it("proposes a trade from the checked players", async () => {
    expect(
      await proposeTradeAction(
        IDLE,
        form({
          leagueId: "l1",
          recipientTeamId: "t2",
          give: ["a1", "a2"],
          get: ["b1", new Blob(["x"])],
          message: "Fair?",
        }),
      ),
    ).toEqual({ status: "saved", message: "Offer sent." });
    expect(mocks.proposeTrade).toHaveBeenCalledWith({
      leagueId: "l1",
      userId: "user_1",
      recipientTeamId: "t2",
      giveAthleteIds: ["a1", "a2"],
      getAthleteIds: ["b1"],
      message: "Fair?",
      now: expect.any(Date),
    });
  });

  it("accepts, turns down or withdraws an offer", async () => {
    expect(
      await respondTradeAction(IDLE, form({ offerId: "o1", accept: "true" })),
    ).toEqual({ status: "saved", message: "Trade done." });
    expect(
      await respondTradeAction(IDLE, form({ offerId: "o1", accept: "false" })),
    ).toEqual({ status: "saved", message: "Offer turned down." });
    expect(mocks.respondToTrade.mock.calls.map(([i]) => i.accept)).toEqual([
      true,
      false,
    ]);
    expect(await cancelTradeAction(IDLE, form({ offerId: "o1" }))).toEqual({
      status: "saved",
      message: "Offer withdrawn.",
    });
  });

  it("passes a broken rule through", async () => {
    mocks.respondToTrade.mockRejectedValueOnce(rule("Settled."));
    expect(
      await respondTradeAction(IDLE, form({ offerId: "o1", accept: "true" })),
    ).toEqual({ status: "error", message: "Settled." });
  });
});
