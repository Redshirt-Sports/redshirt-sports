const { mockPublic, mockRecruiting, mockGetWire, mockSchools, mockLimit } =
  vi.hoisted(() => ({
    mockPublic: vi.fn(),
    mockRecruiting: vi.fn(),
    mockGetWire: vi.fn(),
    mockSchools: vi.fn(),
    mockLimit: vi.fn(),
  }));

vi.mock("@/features/portal/portal-queries", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/features/portal/portal-queries")
  >()),
  portalIsPublic: mockPublic,
  recruitingIsPublic: mockRecruiting,
  getPortalWirePage: mockGetWire,
  getCachedPortalWireSchools: mockSchools,
}));
vi.mock("@/server/ratelimit", () => ({
  portalApiRatelimit: { limit: mockLimit },
}));

import { GET as recruitingGET } from "@/app/api/v1/college/[sport]/recruiting/[year]/route";
import { GET as recruitingSchoolsGET } from "@/app/api/v1/college/[sport]/recruiting/[year]/schools/route";
import {
  GET,
  OPTIONS,
} from "@/app/api/v1/college/[sport]/transfer-portal/[year]/route";
import { GET as schoolsGET } from "@/app/api/v1/college/[sport]/transfer-portal/[year]/schools/route";
import { EMPTY_FILTERS } from "@/features/portal/components/wire-format";

const call = (sport: string, year: string, search = "") =>
  GET(
    new Request(
      `https://example.com/api/v1/college/${sport}/transfer-portal/${year}${search}`,
      {
        headers: { "x-forwarded-for": "1.2.3.4" },
      },
    ),
    { params: Promise.resolve({ sport, year }) },
  );

describe("GET /api/v1/college/[sport]/transfer-portal/[year]", () => {
  beforeEach(() => {
    mockPublic.mockReturnValue(true);
    mockLimit.mockResolvedValue({ success: true });
    mockGetWire.mockResolvedValue({ v: 1, rows: [] });
  });
  afterEach(() => vi.clearAllMocks());

  it("answers preflight", async () => {
    const res = await OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("serves the cycle with short edge caching", async () => {
    const res = await call("football", "2026");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ v: 1, rows: [] });
    expect(res.headers.get("cache-control")).toBe(
      "public, s-maxage=60, stale-while-revalidate=86400",
    );
    expect(mockLimit).toHaveBeenCalledWith("portal-api:1.2.3.4");
  });

  it("serves the page the query string asks for", async () => {
    await call("football", "2026", "?status=committed&pos=QB&page=3&sort=junk");
    expect(mockGetWire).toHaveBeenCalledWith("football", 2026, "transfer", {
      ...EMPTY_FILTERS,
      status: "committed",
      position: ["QB"],
      page: 3,
    });
  });

  it("asks for every position in the query string", async () => {
    await call("football", "2026", "?pos=WR&pos=DE");
    expect(mockGetWire).toHaveBeenCalledWith("football", 2026, "transfer", {
      ...EMPTY_FILTERS,
      position: ["DE", "WR"],
    });
  });

  it("is a 404 while the portal is hidden, or for a bad sport or year", async () => {
    mockPublic.mockReturnValueOnce(false);
    expect((await call("football", "2026")).status).toBe(404);
    expect((await call("lacrosse", "2026")).status).toBe(404);
    expect((await call("football", "26")).status).toBe(404);
    mockGetWire.mockResolvedValueOnce(null);
    expect((await call("football", "2026")).status).toBe(404);
    expect(mockLimit).toHaveBeenCalledOnce();
  });

  it("still serves when the rate limiter is unreachable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockLimit.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    expect((await call("football", "2026")).status).toBe(200);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("rate limits and reports failures", async () => {
    mockLimit.mockResolvedValueOnce({ success: false });
    expect((await call("football", "2026")).status).toBe(429);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mockGetWire.mockRejectedValueOnce(new Error("db down"));
    expect((await call("football", "2026")).status).toBe(500);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("GET /api/v1/college/[sport]/recruiting/[year]", () => {
  const recruiting = (year: string) =>
    recruitingGET(
      new Request(
        `https://example.com/api/v1/college/football/recruiting/${year}`,
      ),
      { params: Promise.resolve({ sport: "football", year }) },
    );

  beforeEach(() => {
    mockPublic.mockReturnValue(true);
    mockRecruiting.mockReturnValue(true);
    mockLimit.mockResolvedValue({ success: true });
    mockGetWire.mockResolvedValue({ v: 1, rows: [] });
  });
  afterEach(() => vi.clearAllMocks());

  it("serves a class from the recruiting tracker", async () => {
    const res = await recruiting("2027");
    expect(res.status).toBe(200);
    expect(mockGetWire).toHaveBeenCalledWith(
      "football",
      2027,
      "high_school",
      EMPTY_FILTERS,
    );
  });

  it("is a 404 until recruiting is public", async () => {
    mockRecruiting.mockReturnValue(false);
    expect((await recruiting("2027")).status).toBe(404);
    expect(mockGetWire).not.toHaveBeenCalled();
  });
});

describe("GET /api/v1/college/[sport]/<tracker>/[year]/schools", () => {
  const schools = (handler: typeof schoolsGET, year = "2026") =>
    handler(new Request("https://example.com/x"), {
      params: Promise.resolve({ sport: "football", year }),
    });

  beforeEach(() => {
    mockPublic.mockReturnValue(true);
    mockRecruiting.mockReturnValue(true);
    mockLimit.mockResolvedValue({ success: true });
    mockSchools.mockResolvedValue([{ key: "montana" }]);
  });
  afterEach(() => vi.clearAllMocks());

  it("serves the cycle's schools, cached at the edge", async () => {
    const res = await schools(schoolsGET);
    expect(await res.json()).toEqual({ v: 1, schools: [{ key: "montana" }] });
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
    expect(mockSchools).toHaveBeenCalledWith("football", 2026, "transfer");
    await schools(recruitingSchoolsGET, "2027");
    expect(mockSchools).toHaveBeenLastCalledWith(
      "football",
      2027,
      "high_school",
    );
  });

  it("checks like the page JSON, and fails quietly", async () => {
    expect((await schools(schoolsGET, "26")).status).toBe(404);
    mockLimit.mockResolvedValueOnce({ success: false });
    expect((await schools(schoolsGET)).status).toBe(429);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mockSchools.mockRejectedValueOnce(new Error("db down"));
    expect((await schools(schoolsGET)).status).toBe(500);
    error.mockRestore();
  });
});
