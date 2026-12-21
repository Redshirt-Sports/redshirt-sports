const {
  mockEnv,
  mockCacheTag,
  mockCacheLife,
  mockGetWire,
  mockListSchools,
  mockListCycles,
  mockGetPlayer,
  mockListIndexable,
} = vi.hoisted(() => ({
  mockEnv: {
    PORTAL_PUBLIC: undefined as string | undefined,
    RECRUITING_PUBLIC: undefined as string | undefined,
  },
  mockCacheTag: vi.fn(),
  mockCacheLife: vi.fn(),
  mockGetWire: vi.fn(),
  mockListSchools: vi.fn(),
  mockListCycles: vi.fn(),
  mockGetPlayer: vi.fn(),
  mockListIndexable: vi.fn(),
}));

vi.mock("@/env", () => ({ env: mockEnv }));
vi.mock("next/cache", () => ({
  cacheTag: mockCacheTag,
  cacheLife: mockCacheLife,
}));
vi.mock("@redshirt-sports/db/queries", () => ({
  getPublishedWirePage: mockGetWire,
  listPublishedWireSchools: mockListSchools,
  listPublishedWireCycles: mockListCycles,
  getPublishedPlayer: mockGetPlayer,
  listIndexablePlayers: mockListIndexable,
}));

import { EMPTY_FILTERS } from "@/features/portal/components/wire-format";
import {
  getCachedIndexablePlayers,
  getCachedPortalCycles,
  getCachedPortalPlayer,
  getCachedPortalWireSchools,
  getPortalWirePage,
  isPortalSport,
  PORTAL_CACHE_LIFE,
  parseCycleYear,
  portalIsPublic,
  portalWireJsonPath,
  portalWirePath,
  portalWireSchoolsJsonPath,
  recruitingIsPublic,
} from "@/features/portal/portal-queries";

describe("portal data", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("is public only when PORTAL_PUBLIC is exactly true", () => {
    mockEnv.PORTAL_PUBLIC = undefined;
    expect(portalIsPublic()).toBe(false);
    mockEnv.PORTAL_PUBLIC = "false";
    expect(portalIsPublic()).toBe(false);
    mockEnv.PORTAL_PUBLIC = "true";
    expect(portalIsPublic()).toBe(true);
  });

  it("shows recruiting only when the portal is public too", () => {
    mockEnv.PORTAL_PUBLIC = "true";
    mockEnv.RECRUITING_PUBLIC = undefined;
    expect(recruitingIsPublic()).toBe(false);
    mockEnv.RECRUITING_PUBLIC = "true";
    expect(recruitingIsPublic()).toBe(true);
    mockEnv.PORTAL_PUBLIC = "false";
    expect(recruitingIsPublic()).toBe(false);
  });

  it("knows its sports, years, and paths", () => {
    expect(isPortalSport("football")).toBe(true);
    expect(isPortalSport("womens-basketball")).toBe(true);
    expect(isPortalSport("lacrosse")).toBe(false);
    expect(parseCycleYear("2026")).toBe(2026);
    expect(parseCycleYear("1999")).toBeNull();
    expect(parseCycleYear("2101")).toBeNull();
    expect(parseCycleYear("26")).toBeNull();
    expect(parseCycleYear("2026.5")).toBeNull();
    expect(portalWirePath("football")).toBe(
      "/college/football/transfer-portal",
    );
    expect(portalWirePath("football", 2025)).toBe(
      "/college/football/transfer-portal/2025",
    );
    expect(portalWireJsonPath("football", 2026)).toBe(
      "/api/v1/college/football/transfer-portal/2026",
    );
    expect(portalWireSchoolsJsonPath("football", 2026, "high_school")).toBe(
      "/api/v1/college/football/recruiting/2026/schools",
    );
  });

  it("caches each tracker page under its push tag", async () => {
    mockGetWire.mockResolvedValue({ rows: [] });
    expect(await getPortalWirePage("football", 2026)).toEqual({ rows: [] });
    expect(mockCacheTag).toHaveBeenCalledWith("portal:football:2026");
    expect(mockCacheLife).toHaveBeenCalledWith(PORTAL_CACHE_LIFE);
    expect(mockGetWire).toHaveBeenCalledWith(
      "football",
      2026,
      "transfer",
      EMPTY_FILTERS,
      50,
    );

    // Recruiting is its own tracker, with its own tag.
    await getPortalWirePage("football", 2027, "high_school", {
      position: ["QB"],
      page: 2,
    });
    expect(mockCacheTag).toHaveBeenCalledWith("recruiting:football:2027");
    expect(mockGetWire).toHaveBeenLastCalledWith(
      "football",
      2027,
      "high_school",
      { ...EMPTY_FILTERS, position: ["QB"], page: 2 },
      50,
    );
  });

  it("sends a search straight to Postgres, uncached", async () => {
    mockGetWire.mockResolvedValue({ rows: [] });
    await getPortalWirePage("football", 2026, "transfer", { q: "brooks" }, 5);
    expect(mockCacheTag).not.toHaveBeenCalled();
    expect(mockGetWire).toHaveBeenCalledWith(
      "football",
      2026,
      "transfer",
      { ...EMPTY_FILTERS, q: "brooks" },
      5,
    );
  });

  it("caches the cycle's school list under its push tag", async () => {
    mockListSchools.mockResolvedValue([]);
    expect(await getCachedPortalWireSchools("football", 2026)).toEqual([]);
    expect(mockCacheTag).toHaveBeenCalledWith("portal:football:2026");
    expect(mockListSchools).toHaveBeenCalledWith("football", 2026, "transfer");
  });

  it("defaults to the newest published cycle, else the current one", async () => {
    mockListCycles.mockResolvedValueOnce([2026, 2025]);
    expect(await getCachedPortalCycles("football")).toEqual({
      cycles: [2026, 2025],
      current: 2026,
    });
    expect(mockCacheTag).toHaveBeenCalledWith("portal:players");

    vi.useFakeTimers();
    vi.setSystemTime(new Date(Date.UTC(2026, 10, 13)));
    mockListCycles.mockResolvedValueOnce([]);
    expect(await getCachedPortalCycles("football")).toEqual({
      cycles: [],
      current: 2027,
    });
  });

  it("caches each player page under that player's tag alone", async () => {
    mockGetPlayer.mockResolvedValue(null);
    expect(await getCachedPortalPlayer(100000)).toBeNull();
    expect(mockCacheTag).toHaveBeenCalledWith("player:100000");
    expect(mockGetPlayer).toHaveBeenCalledWith(100000);
  });

  it("caches the indexable players under the index tag", async () => {
    mockListIndexable.mockResolvedValue([
      {
        id: 100000,
        slug: "jalen-brooks",
        publishedAt: new Date("2026-01-06T00:00:00.000Z"),
      },
    ]);
    expect(await getCachedIndexablePlayers()).toEqual([
      {
        id: 100000,
        slug: "jalen-brooks",
        publishedAt: "2026-01-06T00:00:00.000Z",
      },
    ]);
    expect(mockCacheTag).toHaveBeenCalledWith("portal:players");
  });
});
