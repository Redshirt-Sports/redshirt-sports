// @vitest-environment node
// happy-dom drops the Cookie header, and draft mode is read from a cookie.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";

const { mockFetch, mockAuthProxy } = vi.hoisted(() => ({
  mockFetch: vi.fn(),
  mockAuthProxy: vi.fn(),
}));

vi.mock("@redshirt-sports/sanity/client", () => ({
  client: { withConfig: () => ({ fetch: mockFetch }) },
}));
vi.mock("@redshirt-sports/db/queries", () => ({
  getPublishedPlayerAddress: vi.fn(),
  getPollBySportSlugAndPollSlug: vi.fn(),
}));
vi.mock("@/utils/redis", () => ({ default: { get: vi.fn(), set: vi.fn() } }));
// One answer per test file would hide repeat lookups, so don't cache here.
vi.mock("@/features/articles/article-slug-cache", () => ({
  createArticleSlugCache:
    (load: (slug: string) => Promise<boolean>) => (slug: string) =>
      load(slug),
}));
vi.mock("@redshirt-sports/auth/proxy", () => ({
  authMiddleware: () => mockAuthProxy,
}));

import proxy, { handleArticleProxy, TOP_LEVEL_ROUTES } from "@/proxy";

const request = (path: string, cookie?: string) =>
  new NextRequest(new URL(path, "https://redshirtsports.com"), {
    headers: cookie ? { cookie } : undefined,
  });

const passedThrough = (res: Response) =>
  res.headers.get("x-middleware-next") === "1";
const rewrittenTo = (res: Response) => res.headers.get("x-middleware-rewrite");

describe("article proxy", () => {
  afterEach(() => vi.clearAllMocks());

  it("lets a published article through", async () => {
    mockFetch.mockResolvedValueOnce(true);
    const res = await handleArticleProxy(request("/projecting-upsets"));
    expect(passedThrough(res)).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(expect.any(String), {
      slug: "projecting-upsets",
    });
  });

  it("answers an unknown slug with the not-found page and a 404", async () => {
    mockFetch.mockResolvedValueOnce(false);
    const res = await handleArticleProxy(request("/no-such-story/"));
    expect(res.status).toBe(404);
    expect(rewrittenTo(res)).toBe("https://redshirtsports.com/_not-found");
  });

  it("looks up the decoded slug, and 404s bad encoding without a lookup", async () => {
    mockFetch.mockResolvedValueOnce(true);
    await handleArticleProxy(request("/caf%C3%A9"));
    expect(mockFetch).toHaveBeenCalledWith(expect.any(String), {
      slug: "café",
    });
    mockFetch.mockClear();

    const bad = await handleArticleProxy(request("/%E0%A4%A"));
    expect(bad.status).toBe(404);
    expect(rewrittenTo(bad)).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    "/about",
    "/college",
    "/robots.txt",
    "/news-sitemap.xml",
    "/_not-found",
    "/college/football",
  ])("passes %s through without a lookup", async (path) => {
    const res = await handleArticleProxy(request(path));
    expect(passedThrough(res)).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("passes through in draft mode, so Studio can preview unpublished drafts", async () => {
    const res = await handleArticleProxy(
      request("/draft-only", "__prerender_bypass=1"),
    );
    expect(passedThrough(res)).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("passes through when Sanity can't answer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockFetch.mockRejectedValueOnce(new Error("down"));
    const res = await handleArticleProxy(request("/some-story"));
    expect(passedThrough(res)).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("keeps Clerk off article paths and on the auth ones", async () => {
    const event = {} as Parameters<typeof proxy>[1];
    mockFetch.mockResolvedValueOnce(false);
    const res = await proxy(request("/no-such-story"), event);
    expect(res?.status).toBe(404);
    expect(mockAuthProxy).not.toHaveBeenCalled();
    mockFetch.mockClear();

    mockAuthProxy.mockResolvedValueOnce("auth");
    expect(await proxy(request("/onboarding"), event)).toBe("auth");
    // Fantasy is signed-in only, so Clerk has to see it.
    mockAuthProxy.mockResolvedValueOnce("auth");
    expect(await proxy(request("/fantasy"), event)).toBe("auth");
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe("top-level routes", () => {
  /** Every top-level route under app/, with route groups opened up. */
  function appTopLevel(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) =>
        entry.name.startsWith("(")
          ? appTopLevel(join(dir, entry.name))
          : [entry.name],
      );
  }

  it("names every route in app/, so none is checked as an article", () => {
    const routes = appTopLevel(join(__dirname, "../../app")).filter(
      // Dotted names (.well-known) are passed through as files.
      (name) =>
        !name.startsWith("[") && !name.includes(".") && name !== "styles",
    );
    for (const route of routes) {
      expect(TOP_LEVEL_ROUTES, route).toContain(route);
    }
  });
});
