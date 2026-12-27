// @vitest-environment node
import { NextRequest } from "next/server";

const { mockFetch, mockPoll, mockAuthProxy } = vi.hoisted(() => ({
  mockFetch: vi.fn(),
  mockPoll: vi.fn(),
  mockAuthProxy: vi.fn(),
}));

vi.mock("@redshirt-sports/sanity/client", () => ({
  client: { withConfig: () => ({ fetch: mockFetch }) },
}));
vi.mock("@redshirt-sports/db/queries", () => ({
  getPublishedPlayerAddress: vi.fn(),
  getPollBySportSlugAndPollSlug: mockPoll,
}));
vi.mock("@/utils/redis", () => ({ default: { get: vi.fn(), set: vi.fn() } }));
vi.mock("@/features/articles/article-slug-cache", () => ({
  createArticleSlugCache:
    (load: (path: string) => Promise<boolean>) => (path: string) =>
      load(path),
}));
vi.mock("@redshirt-sports/auth/proxy", () => ({
  authMiddleware: () => mockAuthProxy,
}));

import proxy from "@/proxy";

const event = {} as Parameters<typeof proxy>[1];
const visit = async (path: string, cookie?: string) =>
  (await proxy(
    new NextRequest(new URL(path, "https://redshirtsports.com"), {
      headers: cookie ? { cookie } : undefined,
    }),
    event,
  )) as Response;
const passedThrough = (res: Response) =>
  res.headers.get("x-middleware-next") === "1";

describe("section proxy", () => {
  afterEach(() => vi.resetAllMocks());

  it.each([
    ["/college/teams/montana", { type: "school", slug: "montana" }],
    ["/people/jane-doe/", { type: "author", slug: "jane-doe" }],
    ["/legal/privacy", { type: "legal", slug: "privacy" }],
    [
      "/college/football/news",
      { sport: "football", division: "", conference: "" },
    ],
    [
      "/college/football/news/fcs/big-sky",
      { sport: "football", division: "fcs", conference: "big-sky" },
    ],
  ])(
    "checks %s, passing a real one and 404ing the rest",
    async (path, params) => {
      mockFetch.mockResolvedValueOnce(true);
      expect(passedThrough(await visit(path))).toBe(true);
      expect(mockFetch).toHaveBeenCalledWith(expect.any(String), params);

      mockFetch.mockResolvedValueOnce(false);
      const missing = await visit(path);
      expect(missing.status).toBe(404);
      expect(missing.headers.get("x-middleware-rewrite")).toBe(
        "https://redshirtsports.com/_not-found",
      );
      expect(mockAuthProxy).not.toHaveBeenCalled();
    },
  );

  it("404s a page past an author's last article", async () => {
    mockFetch.mockResolvedValueOnce(true);
    expect(passedThrough(await visit("/people/jane-doe?page=3"))).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(expect.any(String), {
      slug: "jane-doe",
      from: 24,
    });

    mockFetch.mockResolvedValueOnce(false);
    expect((await visit("/people/jane-doe?page=99")).status).toBe(404);
  });

  it("404s sports we don't cover without a lookup", async () => {
    expect((await visit("/college/cricket/rankings")).status).toBe(404);
    expect((await visit("/college/constructor/ratings/fcs")).status).toBe(404);
    expect(mockPoll).not.toHaveBeenCalled();
  });

  it("checks a poll exists, for every page under it", async () => {
    mockPoll.mockResolvedValueOnce({ id: "poll" });
    const week = "/college/football/rankings/fcs/2025/5/ballots";
    expect(passedThrough(await visit(week))).toBe(true);
    expect(mockPoll).toHaveBeenCalledWith({
      sportSlug: "football",
      pollSlug: "fcs",
    });
    mockPoll.mockResolvedValueOnce(null);
    expect((await visit("/college/football/rankings/zzz")).status).toBe(404);
  });

  it.each([
    "/college/football/rankings",
    "/college/football/ratings/fcs",
    "/college/teams/sitemap.xml",
  ])("passes %s through without a lookup", async (path) => {
    expect(passedThrough(await visit(path))).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockPoll).not.toHaveBeenCalled();
  });

  it("passes draft mode through, and 404s bad encoding", async () => {
    const draft = await visit("/people/new-writer", "__prerender_bypass=1");
    expect(passedThrough(draft)).toBe(true);
    expect((await visit("/people/%E0%A4%A")).status).toBe(404);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("passes through when the lookup fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockFetch.mockRejectedValueOnce(new Error("down"));
    expect(passedThrough(await visit("/people/jane-doe"))).toBe(true);
    warn.mockRestore();
  });
});
