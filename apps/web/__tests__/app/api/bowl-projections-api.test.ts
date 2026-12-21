const { mockAll, mockAuthors } = vi.hoisted(() => ({
  mockAll: vi.fn(),
  mockAuthors: vi.fn(),
}));

vi.mock("@/lib/sanity-fetch", () => ({ sanityFetchPage: vi.fn() }));
vi.mock("@redshirt-sports/db/queries", () => ({}));
vi.mock("@/features/bowls/bowls-queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/bowls/bowls-queries")>()),
  getCachedAllPublishedBowls: mockAll,
  getBowlAuthors: mockAuthors,
}));

import { GET, OPTIONS } from "@/app/api/v1/bowls/projections/route";

const row = (overrides: Record<string, unknown>) => ({
  id: "00000000-0000-4000-8000-000000000001",
  kind: "projection",
  year: 2026,
  weekNumber: 14,
  authorSanityId: "author-jane",
  ...overrides,
});

describe("bowl projections API", () => {
  it("lists published projections for the Studio picker, by name", async () => {
    mockAll.mockResolvedValue([
      row({
        id: "official",
        kind: "official",
        weekNumber: null,
        authorSanityId: null,
      }),
      row({ id: "jane-14" }),
      row({ id: "gone-13", weekNumber: 13, authorSanityId: "author-gone" }),
    ]);
    mockAuthors.mockResolvedValue(
      new Map([
        ["author-jane", { name: "Jane Doe", slug: "jane-doe", image: null }],
      ]),
    );

    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      projections: [
        { id: "official", label: "2026 · Official lineup" },
        { id: "jane-14", label: "2026 · Week 14 projection · Jane Doe" },
        { id: "gone-13", label: "2026 · Week 13 projection" },
      ],
    });
    expect(mockAuthors).toHaveBeenCalledWith([
      null,
      "author-jane",
      "author-gone",
    ]);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
  });

  it("answers CORS preflight", () => {
    const res = OPTIONS();
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-methods")).toContain("GET");
  });
});
