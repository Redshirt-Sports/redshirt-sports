const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  pollDraft: vi.fn(),
  snapshotLineups: vi.fn(),
  finalizeWeeks: vi.fn(),
  processWaivers: vi.fn(),
  advanceDueDrafts: vi.fn(),
  capture: vi.fn(),
}));

vi.mock("@redshirt-sports/auth/server", () => ({ auth: mocks.auth }));
vi.mock("@redshirt-sports/db/fantasy", () => ({
  pollDraft: mocks.pollDraft,
  snapshotLineups: mocks.snapshotLineups,
  finalizeWeeks: mocks.finalizeWeeks,
  processWaivers: mocks.processWaivers,
  advanceDueDrafts: mocks.advanceDueDrafts,
}));
vi.mock("@sentry/nextjs", () => ({ captureException: mocks.capture }));

import { GET as cron } from "@/app/api/cron/fantasy/route";
import { GET as poll } from "@/app/api/fantasy/drafts/[leagueId]/route";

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
      lineups: 12,
      weeks: 1,
      waivers: 2,
      drafts: 0,
    });
    const order = [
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
