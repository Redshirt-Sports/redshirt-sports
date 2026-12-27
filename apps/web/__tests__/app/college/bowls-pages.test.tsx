import { render, screen } from "@testing-library/react";

import { bowlEdition, bowlModel } from "@/__tests__/helpers/bowl-fixtures";
import { resolveSuspense } from "@/__tests__/helpers/ratings-fixtures";

const data = vi.hoisted(() => ({
  loadBowlProjectionPage: vi.fn(),
  loadBowlSeasonPage: vi.fn(),
  loadLatestBowlPage: vi.fn(),
}));
const mockGetPageMetadata = vi.hoisted(() => vi.fn((input: unknown) => input));

vi.mock("@/components/json-ld", () => ({
  JsonLdScript: ({ data, id }: { data: unknown; id: string }) => (
    <script type="application/ld+json" id={id} data-testid="json-ld">
      {JSON.stringify(data)}
    </script>
  ),
}));
vi.mock("@/lib/sanity-fetch", () => ({ sanityFetchPage: vi.fn() }));
vi.mock("@redshirt-sports/db/queries", () => ({}));
vi.mock("@/features/bowls/bowls-queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/bowls/bowls-queries")>()),
  ...data,
}));
vi.mock("@/lib/global-seo-settings", () => ({
  fetchGlobalSeoSettings: async () => ({ footerLogo: { id: "image-logo" } }),
  getPageMetadata: mockGetPageMetadata,
}));
vi.mock("@/features/bowls/components/bowl-page-view", () => ({
  BowlPageView: ({
    model,
    logo,
  }: {
    model: { edition: { id: string } };
    logo: { id: string };
  }) => (
    <div data-testid="view">
      {model.edition.id} {logo.id}
    </div>
  ),
}));

import SeasonPage, {
  generateMetadata as seasonMetadata,
} from "@/app/college/[sport]/bowls/[year]/page";
import ProjectionPage, {
  generateMetadata as projectionMetadata,
} from "@/app/college/[sport]/bowls/[year]/projections/[author]/[week]/page";
import LandingPage, {
  generateMetadata as landingMetadata,
} from "@/app/college/[sport]/bowls/page";

const model = bowlModel();

describe("bowl pages", () => {
  beforeEach(() => {
    for (const load of Object.values(data)) {
      load.mockReset().mockResolvedValue(model);
    }
    mockGetPageMetadata.mockClear();
  });

  it("renders the landing page and its metadata", async () => {
    const params = Promise.resolve({ sport: "football" });
    await expect(landingMetadata({ params })).resolves.toEqual({
      title: "2026 Bowl Projections After Week 14",
      description:
        "Jane Doe's projected matchup for every 2026 bowl game after Week 14.",
      slug: "/college/football/bowls",
    });
    render(await resolveSuspense(LandingPage({ params })));
    expect(screen.getByTestId("view")).toHaveTextContent(
      "projection-14 image-logo",
    );
    expect(data.loadLatestBowlPage).toHaveBeenCalledWith({ sport: "football" });
  });

  it("renders a season page and its metadata", async () => {
    const params = Promise.resolve({ sport: "football", year: "2026" });
    // The newest season duplicates the landing page, so names it canonical.
    await expect(seasonMetadata({ params })).resolves.toMatchObject({
      slug: "/college/football/bowls",
    });
    render(await resolveSuspense(SeasonPage({ params })));
    expect(screen.getByTestId("view")).toHaveTextContent("projection-14");
    expect(data.loadBowlSeasonPage).toHaveBeenCalledWith({
      sport: "football",
      year: "2026",
    });
  });

  it("keeps an older season's page as its own canonical", async () => {
    data.loadBowlSeasonPage.mockResolvedValue(
      bowlModel({ edition: bowlEdition({ year: 2025 }) }),
    );
    const params = Promise.resolve({ sport: "football", year: "2025" });
    await expect(seasonMetadata({ params })).resolves.toMatchObject({
      slug: "/college/football/bowls/2025",
    });
  });

  it("names the writer in a projection page's title", async () => {
    const params = Promise.resolve({
      sport: "football",
      year: "2026",
      author: "jane-doe",
      week: "week-14",
    });
    await expect(projectionMetadata({ params })).resolves.toEqual({
      title: "2026 Bowl Projections After Week 14 by Jane Doe",
      description:
        "Jane Doe's projected matchup for every 2026 bowl game after Week 14.",
      slug: "/college/football/bowls/2026/projections/jane-doe/week-14",
    });
    render(await resolveSuspense(ProjectionPage({ params })));
    expect(screen.getByTestId("view")).toHaveTextContent("projection-14");

    data.loadBowlProjectionPage.mockResolvedValue(
      bowlModel({ edition: bowlEdition({ author: null }) }),
    );
    await expect(projectionMetadata({ params })).resolves.toMatchObject({
      title: "2026 Bowl Projections After Week 14",
    });
  });
});
