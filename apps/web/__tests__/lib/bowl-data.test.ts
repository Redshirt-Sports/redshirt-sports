import {
  bowlEdition,
  bowlGame,
  bowlPick,
  bowlSummary,
  bowlTeam,
  jane,
  officialEdition,
} from "@/__tests__/helpers/bowl-fixtures";

const db = vi.hoisted(() => ({
  getPublishedBowlProjection: vi.fn(),
  getPublishedBowlProjections: vi.fn(),
  listAllPublishedBowlProjections: vi.fn(),
  listPublishedBowlSeasons: vi.fn(),
}));
const { mockSanityFetch } = vi.hoisted(() => ({ mockSanityFetch: vi.fn() }));

vi.mock("@redshirt-sports/db/queries", () => db);
vi.mock("@/lib/sanity-fetch", () => ({ sanityFetchPage: mockSanityFetch }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import {
  bowlDescription,
  bowlEditionLabel,
  bowlEditionPath,
  bowlTitle,
  getBowlAuthors,
  getCachedAllPublishedBowls,
  getCachedPublishedBowlProjection,
  loadBowlProjectionPage,
  loadBowlSeasonPage,
  loadLatestBowlPage,
  parseBowlWeek,
} from "@/features/bowls/bowls-queries";

const official = bowlSummary({
  id: "official",
  kind: "official",
  weekId: null,
  weekNumber: null,
  authorSanityId: null,
});
const week14 = bowlSummary();
const week13 = bowlSummary({
  id: "projection-13",
  weekNumber: 13,
  authorSanityId: "author-gone",
});

const game = bowlGame();
const picks = [bowlPick(game.id, "a", bowlTeam("Alabama"))];

describe("bowl data", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.listPublishedBowlSeasons.mockResolvedValue([2026, 2025]);
    db.getPublishedBowlProjections.mockResolvedValue({
      official: null,
      projections: [week14, week13],
    });
    db.getPublishedBowlProjection.mockImplementation(async (id: string) => ({
      projection: [official, week14, week13].find((row) => row.id === id),
      games: [game],
      picks,
    }));
    mockSanityFetch.mockResolvedValue({
      data: [
        { _id: jane.id, name: jane.name, slug: jane.slug, image: null },
        // No author page, so no byline link: left out.
        { _id: "author-noslug", name: "No Slug", slug: null, image: null },
      ],
    });
  });

  it("parses week segments", () => {
    expect(parseBowlWeek("week-14")).toBe(14);
    expect(parseBowlWeek("14")).toBeNull();
  });

  it("builds paths and labels for projections and the official lineup", () => {
    const projection = bowlEdition();
    expect(bowlEditionPath(projection)).toBe(
      "/college/football/bowls/2026/projections/jane-doe/week-14",
    );
    expect(bowlEditionLabel(projection)).toBe("Week 14 projection · Jane Doe");
    expect(bowlEditionPath(officialEdition())).toBe(
      "/college/football/bowls/2026",
    );
    expect(bowlEditionLabel(officialEdition())).toBe("Official lineup");
    // A writer without an author page: the season page, no name.
    const orphan = bowlEdition({ author: null });
    expect(bowlEditionPath(orphan)).toBe("/college/football/bowls/2026");
    expect(bowlEditionLabel(orphan)).toBe("Week 14 projection");
  });

  it("titles and describes each kind", () => {
    expect(bowlTitle(officialEdition())).toBe(
      "2026 College Football Bowl Schedule",
    );
    expect(bowlDescription(officialEdition())).toBe(
      "Every 2026 college football bowl game and matchup, from Redshirt Sports.",
    );
    expect(bowlTitle(bowlEdition())).toBe(
      "2026 Bowl Projections After Week 14",
    );
    expect(bowlDescription(bowlEdition())).toBe(
      "Jane Doe's projected matchup for every 2026 bowl game after Week 14.",
    );
    expect(bowlDescription(bowlEdition({ author: null }))).toMatch(/^Our /);
  });

  it("reads bylines only for ids it has, published and without stega", async () => {
    await expect(getBowlAuthors([null])).resolves.toEqual(new Map());
    expect(mockSanityFetch).not.toHaveBeenCalled();

    const authors = await getBowlAuthors([jane.id, jane.id, "author-noslug"]);
    expect([...authors.keys()]).toEqual([jane.id]);
    expect(mockSanityFetch).toHaveBeenCalledWith(
      expect.objectContaining({
        params: { ids: [jane.id, "author-noslug"] },
        perspective: "published",
        stega: false,
      }),
    );
  });

  it("lays out a published projection, and nothing for a draft", async () => {
    const published = await getCachedPublishedBowlProjection("projection-14");
    expect(published?.matchups[0]?.a?.team.schoolId).toBe("Alabama");
    db.getPublishedBowlProjection.mockResolvedValueOnce(null);
    await expect(getCachedPublishedBowlProjection("draft")).resolves.toBeNull();
  });

  it("lists every published projection for the sitemap", async () => {
    db.listAllPublishedBowlProjections.mockResolvedValue([week14]);
    await expect(getCachedAllPublishedBowls()).resolves.toEqual([week14]);
  });

  it("features the newest projection until the official lineup publishes", async () => {
    const model = await loadBowlSeasonPage({ sport: "football", year: "2026" });
    expect(model.edition.id).toBe("projection-14");
    expect(model.edition.author).toEqual(jane);
    // Week 13's writer has no author page.
    expect(model.editions[1]?.author).toBeNull();
    expect(model.seasons).toEqual([2026, 2025]);
    expect(model.matchups).toHaveLength(1);

    db.getPublishedBowlProjections.mockResolvedValue({
      official,
      projections: [week14],
    });
    const withOfficial = await loadBowlSeasonPage({
      sport: "football",
      year: "2026",
    });
    expect(withOfficial.edition.id).toBe("official");
    expect(withOfficial.edition.author).toBeNull();
  });

  it("marks teams new to a bowl since the writer's previous week", async () => {
    const week12 = bowlSummary({ id: "projection-12", weekNumber: 12 });
    const ownWeek13 = bowlSummary({ id: "projection-13-own", weekNumber: 13 });
    db.getPublishedBowlProjections.mockResolvedValue({
      official: null,
      // Another writer's week 13 and an older week of Jane's don't count.
      projections: [week14, ownWeek13, week13, week12],
    });
    db.getPublishedBowlProjection.mockImplementation(async (id: string) => ({
      projection: [week14, week13, ownWeek13, week12].find(
        (row) => row.id === id,
      ),
      // A bowl nobody has filled yet.
      games: [game, bowlGame({ id: "game-open", slug: "open" })],
      picks:
        id === "projection-14"
          ? [
              bowlPick(game.id, "a", bowlTeam("Alabama")),
              bowlPick(game.id, "b", bowlTeam("Rice")),
            ]
          : // Last week Rice was on the other side: still not new.
            [
              bowlPick(game.id, "a", bowlTeam("Rice")),
              bowlPick(game.id, "b", bowlTeam("Tulane")),
            ],
    }));

    const model = await loadBowlSeasonPage({ sport: "football", year: "2026" });
    expect(model.changes?.since.id).toBe("projection-13-own");
    expect(model.changes?.keys).toEqual([`${game.id}:Alabama`]);

    // The oldest week has nothing to compare with.
    const first = await loadBowlProjectionPage({
      sport: "football",
      year: "2026",
      author: "jane-doe",
      week: "week-12",
    });
    expect(first.changes).toBeNull();
  });

  it("compares nothing for the official lineup or a vanished earlier week", async () => {
    db.getPublishedBowlProjections.mockResolvedValue({
      official,
      projections: [week14, bowlSummary({ id: "gone", weekNumber: 13 })],
    });
    db.getPublishedBowlProjection.mockImplementation(async (id: string) =>
      id === "gone"
        ? null
        : {
            projection: [official, week14].find((row) => row.id === id),
            games: [game],
            picks,
          },
    );
    await expect(
      loadBowlSeasonPage({ sport: "football", year: "2026" }),
    ).resolves.toMatchObject({ changes: null });
    await expect(
      loadBowlProjectionPage({
        sport: "football",
        year: "2026",
        author: "jane-doe",
        week: "week-14",
      }),
    ).resolves.toMatchObject({ changes: null });
  });

  it("404s an unknown sport, a bad year, an empty season and a vanished projection", async () => {
    await expect(
      loadBowlSeasonPage({ sport: "mens-basketball", year: "2026" }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(
      loadBowlSeasonPage({ sport: "football", year: "26" }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    db.getPublishedBowlProjections.mockResolvedValueOnce({
      official: null,
      projections: [],
    });
    await expect(
      loadBowlSeasonPage({ sport: "football", year: "2026" }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    db.getPublishedBowlProjection.mockResolvedValueOnce(null);
    await expect(
      loadBowlSeasonPage({ sport: "football", year: "2026" }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("finds one writer's week, and 404s anything else", async () => {
    const model = await loadBowlProjectionPage({
      sport: "football",
      year: "2026",
      author: "jane-doe",
      week: "week-14",
    });
    expect(model.edition.id).toBe("projection-14");

    for (const input of [
      { author: "jane-doe", week: "week-12" },
      { author: "someone-else", week: "week-14" },
      { author: "jane-doe", week: "14" },
    ]) {
      await expect(
        loadBowlProjectionPage({ sport: "football", year: "2026", ...input }),
      ).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });

  it("opens the newest season on the landing page, and 404s before any", async () => {
    const model = await loadLatestBowlPage({ sport: "football" });
    expect(model.edition.year).toBe(2026);
    expect(db.getPublishedBowlProjections).toHaveBeenCalledWith({
      sportSlug: "football",
      year: 2026,
    });

    db.listPublishedBowlSeasons.mockResolvedValueOnce([]);
    await expect(loadLatestBowlPage({ sport: "football" })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });
});
