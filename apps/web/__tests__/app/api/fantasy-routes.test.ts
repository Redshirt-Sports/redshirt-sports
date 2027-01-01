const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  pollDraft: vi.fn(),
  snapshotLineups: vi.fn(),
  finalizeWeeks: vi.fn(),
  processWaivers: vi.fn(),
  advanceDueDrafts: vi.fn(),
  syncFantasySchedule: vi.fn(),
  pullStatCorrections: vi.fn(),
  runLiveScoring: vi.fn(),
  revalidateTag: vi.fn(),
  cachedLivePoints: vi.fn(),
  capture: vi.fn(),
  captureMessage: vi.fn(),
}));

vi.mock("@redshirt-sports/auth/server", () => ({ auth: mocks.auth }));
vi.mock("@redshirt-sports/db/fantasy", () => ({
  pollDraft: mocks.pollDraft,
  snapshotLineups: mocks.snapshotLineups,
  finalizeWeeks: mocks.finalizeWeeks,
  processWaivers: mocks.processWaivers,
  advanceDueDrafts: mocks.advanceDueDrafts,
  syncFantasySchedule: mocks.syncFantasySchedule,
  pullStatCorrections: mocks.pullStatCorrections,
  runLiveScoring: mocks.runLiveScoring,
}));
vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.capture,
  captureMessage: mocks.captureMessage,
}));
vi.mock("next/cache", () => ({ revalidateTag: mocks.revalidateTag }));
vi.mock("@/features/fantasy/fantasy-live-queries", () => ({
  cachedLivePoints: mocks.cachedLivePoints,
}));

import { GET as cron } from "@/app/api/cron/fantasy/route";
import { GET as liveCron } from "@/app/api/cron/fantasy-live/route";
import { GET as poll } from "@/app/api/fantasy/drafts/[leagueId]/route";
import { GET as livePoints } from "@/app/api/fantasy-live/[weekId]/[preset]/route";

const LEAGUE_ID = "503936c6-a25f-49d9-ad66-4cec901ecf4a";
const SECRET = "a-very-long-cron-secret";

afterEach(() => vi.clearAllMocks());

describe("GET /api/fantasy/drafts/[leagueId]", () => {
  const call = (leagueId: string) =>
    poll(new Request(`https://example.com/api/fantasy/drafts/${leagueId}`), {
      params: Promise.resolve({ leagueId }),
    });

  it("needs a signed-in user", async () => {
    mocks.auth.mockResolvedValueOnce({ userId: null });
    expect((await call(LEAGUE_ID)).status).toBe(401);
    expect(mocks.pollDraft).not.toHaveBeenCalled();
  });

  it("404s for a malformed id or a league with no draft", async () => {
    mocks.auth.mockResolvedValue({ userId: "user_1" });
    expect((await call("nope")).status).toBe(404);
    expect(mocks.pollDraft).not.toHaveBeenCalled();
    mocks.pollDraft.mockResolvedValueOnce(null);
    expect((await call(LEAGUE_ID)).status).toBe(404);
  });

  it("returns only where the draft stands, uncached", async () => {
    mocks.auth.mockResolvedValue({ userId: "user_1" });
    mocks.pollDraft.mockResolvedValueOnce({
      status: "live",
      currentPick: 7,
      startsAt: new Date(),
      pickDeadline: new Date(),
    });
    const response = await call(LEAGUE_ID);
    expect(await response.json()).toEqual({ status: "live", currentPick: 7 });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.pollDraft).toHaveBeenCalledWith({
      leagueId: LEAGUE_ID,
      now: expect.any(Date),
    });
  });
});

describe("GET /api/cron/fantasy", () => {
  const original = process.env.CRON_SECRET;
  const call = (authorization?: string) =>
    cron(
      new Request("https://example.com/api/cron/fantasy", {
        headers: authorization ? { authorization } : {},
      }),
    );
  beforeEach(() => {
    process.env.CRON_SECRET = SECRET;
    mocks.snapshotLineups.mockResolvedValue(12);
    mocks.finalizeWeeks.mockResolvedValue(1);
    mocks.processWaivers.mockResolvedValue(2);
    mocks.advanceDueDrafts.mockResolvedValue(0);
    mocks.syncFantasySchedule.mockResolvedValue(0);
    mocks.pullStatCorrections.mockResolvedValue(0);
  });
  afterEach(() => {
    process.env.CRON_SECRET = original;
  });

  it("refuses to run without CRON_SECRET configured", async () => {
    delete process.env.CRON_SECRET;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    error.mockRestore();
  });

  it("rejects a wrong secret", async () => {
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call()).status).toBe(401);
    expect(mocks.snapshotLineups).not.toHaveBeenCalled();
  });

  it("runs every step in order", async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      schedule: 0,
      corrections: 0,
      lineups: 12,
      weeks: 1,
      waivers: 2,
      drafts: 0,
    });
    const order = [
      mocks.syncFantasySchedule,
      mocks.pullStatCorrections,
      mocks.snapshotLineups,
      mocks.finalizeWeeks,
      mocks.processWaivers,
      mocks.advanceDueDrafts,
    ].map((mock) => mock.mock.invocationCallOrder[0]!);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("keeps going past a failed step and reports it", async () => {
    mocks.finalizeWeeks.mockRejectedValueOnce(new Error("db down"));
    mocks.processWaivers.mockRejectedValueOnce("odd");
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      schedule: 0,
      corrections: 0,
      lineups: 12,
      weeks: "db down",
      waivers: "odd",
      drafts: 0,
    });
    expect(mocks.capture).toHaveBeenCalledWith(expect.any(Error), {
      tags: { cron: "fantasy-weeks" },
    });
  });
});

describe("GET /api/cron/fantasy-live", () => {
  const original = process.env.CRON_SECRET;
  const call = (authorization?: string) =>
    liveCron(
      new Request("https://example.com/api/cron/fantasy-live", {
        headers: authorization ? { authorization } : {},
      }),
    );
  const idle = {
    status: "idle",
    games: 0,
    athletes: 0,
    fantasyWeekIds: [],
    failures: [],
  };
  beforeEach(() => {
    process.env.CRON_SECRET = SECRET;
  });
  afterEach(() => {
    process.env.CRON_SECRET = original;
  });

  it("refuses to run without CRON_SECRET or with a wrong one", async () => {
    delete process.env.CRON_SECRET;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await call(`Bearer ${SECRET}`)).status).toBe(500);
    error.mockRestore();
    process.env.CRON_SECRET = SECRET;
    expect((await call("Bearer wrong")).status).toBe(401);
    expect((await call()).status).toBe(401);
    expect(mocks.runLiveScoring).not.toHaveBeenCalled();
  });

  it("does nothing more outside a game window", async () => {
    mocks.runLiveScoring.mockResolvedValueOnce(idle);
    const response = await call(`Bearer ${SECRET}`);
    expect(await response.json()).toEqual(idle);
    expect(mocks.runLiveScoring).toHaveBeenCalledWith({
      now: expect.any(Date),
    });
    expect(mocks.revalidateTag).not.toHaveBeenCalled();
  });

  it("expires the live file of each week whose points changed", async () => {
    mocks.runLiveScoring.mockResolvedValueOnce({
      ...idle,
      status: "live",
      games: 3,
      athletes: 40,
      fantasyWeekIds: ["w1"],
    });
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(mocks.revalidateTag).toHaveBeenCalledWith("fantasy-live:w1", "max");
    expect(mocks.captureMessage).not.toHaveBeenCalled();
  });

  it("reports feeds that failed without failing the run", async () => {
    const failures = [{ sourceGameId: "401", error: "timeout" }];
    mocks.runLiveScoring.mockResolvedValueOnce({ ...idle, failures });
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(mocks.captureMessage).toHaveBeenCalledWith(
      "Live scoring: 1 feed(s) failed",
      { level: "warning", extra: { failures } },
    );
  });

  it("returns 500 when the pass throws", async () => {
    mocks.runLiveScoring.mockRejectedValueOnce(new Error("db down"));
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "db down" });
    mocks.runLiveScoring.mockRejectedValueOnce("odd");
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({
      error: "odd",
    });
    expect(mocks.capture).toHaveBeenCalledWith(expect.any(Error), {
      tags: { cron: "fantasy-live" },
    });
  });
});

describe("GET /api/fantasy-live/[weekId]/[preset]", () => {
  const WEEK_ID = "6f1c2a8e-0c39-4bd4-9b54-1d2f2c3a4b5c";
  const call = (weekId: string, preset: string) =>
    livePoints(
      new Request(`https://example.com/api/fantasy-live/${weekId}/${preset}`),
      {
        params: Promise.resolve({ weekId, preset }),
      },
    );

  it("404s for a malformed week or an unknown preset", async () => {
    expect((await call("nope", "ppr")).status).toBe(404);
    expect((await call(WEEK_ID, "toString")).status).toBe(404);
    expect((await call(WEEK_ID, "superflex")).status).toBe(404);
    expect(mocks.cachedLivePoints).not.toHaveBeenCalled();
  });

  it("serves the shared copy, cacheable at the CDN", async () => {
    const body = { at: "2026-09-19T20:00:00.000Z", points: { a1: 12.5 } };
    mocks.cachedLivePoints.mockResolvedValueOnce(body);
    const response = await call(WEEK_ID, "half-ppr");
    expect(await response.json()).toEqual(body);
    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=30, stale-while-revalidate=30",
    );
    expect(mocks.cachedLivePoints).toHaveBeenCalledWith(WEEK_ID, "half-ppr");
  });
});
