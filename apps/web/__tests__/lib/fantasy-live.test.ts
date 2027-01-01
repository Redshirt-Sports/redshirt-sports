const mocks = vi.hoisted(() => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  getLivePoints: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheTag: mocks.cacheTag,
  cacheLife: mocks.cacheLife,
}));
vi.mock("@redshirt-sports/db/fantasy", () => ({
  getLivePoints: mocks.getLivePoints,
}));

import { cachedLivePoints } from "@/features/fantasy/fantasy-live-queries";

describe("cachedLivePoints", () => {
  it("tags the week, refreshes every minute and stamps the read", async () => {
    mocks.getLivePoints.mockResolvedValueOnce({ a1: 7 });
    const result = await cachedLivePoints("w1", "ppr");
    expect(result.points).toEqual({ a1: 7 });
    expect(Number.isNaN(Date.parse(result.at))).toBe(false);
    expect(mocks.getLivePoints).toHaveBeenCalledWith({
      fantasyWeekId: "w1",
      preset: "ppr",
    });
    expect(mocks.cacheTag).toHaveBeenCalledWith("fantasy-live:w1");
    expect(mocks.cacheLife).toHaveBeenCalledWith({
      stale: 30,
      revalidate: 60,
      expire: 600,
    });
  });
});
