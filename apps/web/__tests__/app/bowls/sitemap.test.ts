import { bowlSummary, jane } from "@/__tests__/helpers/bowl-fixtures";

const data = vi.hoisted(() => ({
  getBowlAuthors: vi.fn(),
  getCachedAllPublishedBowls: vi.fn(),
}));

vi.mock("@/lib/sanity-fetch", () => ({ sanityFetchPage: vi.fn() }));
vi.mock("@redshirt-sports/db/queries", () => ({}));
vi.mock("@/lib/bowl-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bowl-data")>()),
  ...data,
}));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/lib/get-base-url", () => ({
  getBaseUrl: () => "https://www.redshirtsports.com/",
}));

import sitemap from "@/app/bowls/sitemap";

const base = "https://www.redshirtsports.com/college/football/bowls";

describe("bowls sitemap", () => {
  it("lists the landing page, seasons and each writer's weeks, newest date wins", async () => {
    data.getBowlAuthors.mockResolvedValue(new Map([[jane.id, jane]]));
    data.getCachedAllPublishedBowls.mockResolvedValue([
      bowlSummary({ updatedAt: new Date("2026-12-02T00:00:00Z") }),
      // Older, and its writer has no author page: no page of its own.
      bowlSummary({
        id: "p13",
        weekNumber: 13,
        authorSanityId: "author-gone",
        updatedAt: new Date("2026-11-20T00:00:00Z"),
      }),
      // Newer official lineup moves the season and landing dates.
      bowlSummary({
        id: "official",
        kind: "official",
        weekNumber: null,
        authorSanityId: null,
        updatedAt: new Date("2026-12-07T00:00:00Z"),
      }),
      // No dates at all, and no author id.
      bowlSummary({
        id: "old",
        year: 2025,
        authorSanityId: null,
        updatedAt: null as never,
        publishedAt: null,
      }),
      // A dated row after the undated one gives 2025 its date.
      bowlSummary({
        id: "old-dated",
        year: 2025,
        authorSanityId: null,
        updatedAt: null as never,
        publishedAt: new Date("2025-12-01T00:00:00Z"),
      }),
    ]);

    await expect(sitemap()).resolves.toEqual([
      {
        url: base,
        lastModified: new Date("2026-12-07T00:00:00Z"),
        priority: 0.8,
      },
      {
        url: `${base}/2026`,
        lastModified: new Date("2026-12-07T00:00:00Z"),
        priority: 0.7,
      },
      {
        url: `${base}/2025`,
        lastModified: new Date("2025-12-01T00:00:00Z"),
        priority: 0.7,
      },
      {
        url: `${base}/2026/projections/jane-doe/week-14`,
        lastModified: new Date("2026-12-02T00:00:00Z"),
        priority: 0.6,
      },
    ]);
  });

  it("is empty before anything publishes", async () => {
    data.getBowlAuthors.mockResolvedValue(new Map());
    data.getCachedAllPublishedBowls.mockResolvedValue([]);
    await expect(sitemap()).resolves.toEqual([]);
  });
});
