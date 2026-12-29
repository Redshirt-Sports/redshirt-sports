import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

import {
  resolveSuspense,
  weekModel,
} from "@/__tests__/helpers/ratings-fixtures";

const data = vi.hoisted(() => ({
  loadRatingsWeek: vi.fn(),
  loadRatingsSeason: vi.fn(),
  requirePool: vi.fn(),
  getCachedPublicPools: vi.fn(),
  getCachedWeeks: vi.fn(),
  getCachedPredictionGroups: vi.fn(),
}));
const mockGetPageMetadata = vi.hoisted(() => vi.fn((input: unknown) => input));
const mockValidationReport = vi.hoisted(() => vi.fn());

vi.mock("@/features/ratings/ratings-queries", () => data);
vi.mock("@/lib/global-seo-settings", () => ({
  getPageMetadata: mockGetPageMetadata,
}));
vi.mock("@/features/ratings/validation", () => ({
  validationReport: mockValidationReport,
}));
vi.mock("next/link", () => ({
  __esModule: true,
  default: ({
    children,
    href,
    ...rest
  }: {
    children: ReactNode;
    href: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/features/ratings/components/ratings-week-view", () => ({
  RatingsWeekView: ({ sort, basePath }: { sort: string; basePath: string }) => (
    <div data-testid="week-view" data-sort={sort} data-base={basePath} />
  ),
}));
vi.mock("next/server", () => ({
  connection: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/components/json-ld", () => ({
  JsonLdScript: ({ data, id }: { data: unknown; id: string }) => (
    <script type="application/ld+json" id={id}>
      {JSON.stringify(data)}
    </script>
  ),
}));
vi.mock("@/features/ratings/components/ratings-methodology", () => ({
  RatingsMethodology: ({ pools }: { pools: Array<{ label: string }> }) => (
    <div data-testid="method">{pools.map((pool) => pool.label).join(",")}</div>
  ),
}));
vi.mock("@/features/ratings/components/ratings-accuracy", () => ({
  RatingsAccuracy: ({
    poolName,
    summary,
  }: {
    poolName: string;
    summary: { allTime: { games: number } };
  }) => (
    <div data-testid="accuracy">
      {poolName} {summary.allTime.games}
    </div>
  ),
}));

import WeekPage, {
  generateMetadata as weekMeta,
} from "@/app/college/[sport]/ratings/[pool]/[year]/[week]/page";
import AccuracyPage, {
  generateMetadata as accuracyMeta,
} from "@/app/college/[sport]/ratings/[pool]/accuracy/page";
import Loading from "@/app/college/[sport]/ratings/[pool]/loading";
import LatestPage, {
  generateMetadata as latestMeta,
} from "@/app/college/[sport]/ratings/[pool]/page";
import MethodologyPage, {
  generateMetadata as methodologyMeta,
} from "@/app/ratings/methodology/page";
import sitemap from "@/app/ratings/sitemap";

const model = weekModel();
const pool = { sport: "football", pool: "fcs" };
const p = <T,>(value: T) => Promise.resolve(value);

describe("ratings pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    data.loadRatingsWeek.mockResolvedValue(model);
    data.loadRatingsSeason.mockResolvedValue({
      pool: model.pool,
      weeks: model.weeks.slice(0, 2).reverse(),
      years: [2025, 2024],
    });
    data.requirePool.mockResolvedValue(model.pool);
    data.getCachedPublicPools.mockResolvedValue([model.pool]);
    data.getCachedPredictionGroups.mockResolvedValue([
      {
        year: 2025,
        seasonType: 2,
        weekNumber: 2,
        bucket: 1,
        predictions: 1,
        decided: 1,
        correct: 1,
        missSum: 4,
      },
    ]);
    mockValidationReport.mockReturnValue({ championRanks: [] });
  });

  it("announces the loading state", () => {
    render(<Loading />);
    expect(screen.getByText("Loading ratings…")).toBeInTheDocument();
  });

  it("latest page: canonical metadata and the parsed sort", async () => {
    await expect(latestMeta({ params: p(pool) })).resolves.toMatchObject({
      title: "FCS College Football Ratings & Strength of Schedule (2025)",
      slug: "/college/football/ratings/fcs",
    });
    render(
      await resolveSuspense(
        LatestPage({ params: p(pool), searchParams: p({ sort: "sos" }) }),
      ),
    );
    expect(screen.getByTestId("week-view")).toHaveAttribute("data-sort", "sos");
    expect(data.loadRatingsWeek).toHaveBeenCalledWith(pool);
  });

  it("week page: archive metadata and base path", async () => {
    const params = p({ ...pool, year: "2025", week: "postseason" });
    await expect(weekMeta({ params })).resolves.toMatchObject({
      title:
        "2025 Postseason FCS College Football Ratings & Strength of Schedule",
      slug: "/college/football/ratings/fcs/2025/postseason",
    });
    render(await resolveSuspense(WeekPage({ params, searchParams: p({}) })));
    expect(screen.getByTestId("week-view")).toHaveAttribute(
      "data-base",
      "/college/football/ratings/fcs/2025/postseason",
    );
    expect(screen.getByTestId("week-view")).toHaveAttribute("data-sort", "sor");
  });

  it("methodology lists every public pool", async () => {
    await expect(methodologyMeta()).resolves.toMatchObject({
      slug: "/ratings/methodology",
    });
    const { container } = render(await resolveSuspense(MethodologyPage()));
    expect(screen.getByTestId("method")).toHaveTextContent("FCS football");
    const jsonLd = JSON.parse(
      container.querySelector("#ratings-methodology-json-ld")?.textContent ??
        "{}",
    );
    expect(jsonLd["@type"]).toBe("WebPage");
    expect(jsonLd.breadcrumb.itemListElement).toHaveLength(2);
  });

  it("methodology 404s until a pool is public", async () => {
    data.getCachedPublicPools.mockResolvedValue([]);
    await expect(resolveSuspense(MethodologyPage())).rejects.toThrow();
  });

  it("accuracy summarizes the pool's predictions", async () => {
    await expect(accuracyMeta({ params: p(pool) })).resolves.toMatchObject({
      title: "FCS Ratings Accuracy: Every Pick, Week by Week",
      slug: "/college/football/ratings/fcs/accuracy",
    });
    render(await resolveSuspense(AccuracyPage({ params: p(pool) })));
    expect(screen.getByTestId("accuracy")).toHaveTextContent("FCS 1");
    expect(data.getCachedPredictionGroups).toHaveBeenCalledWith(
      "football",
      "fcs",
      "pool-1",
    );
  });
});

describe("ratings sitemap", () => {
  it("lists the methodology, then each public pool's latest, accuracy, and weeks", async () => {
    data.getCachedPublicPools.mockResolvedValue([
      model.pool,
      { ...model.pool, id: "empty", slug: "fbs" },
    ]);
    data.getCachedWeeks.mockImplementation(async (_s: string, slug: string) =>
      slug === "fcs" ? model.weeks : [],
    );
    const urls = (await sitemap()).map((entry) =>
      entry.url.replace(/^https?:\/\/[^/]+/, ""),
    );
    expect(urls[0]).toBe("/ratings/methodology");
    expect(urls).toContain("/college/football/ratings/fcs");
    expect(urls).toContain("/college/football/ratings/fcs/accuracy");
    expect(urls).toContain("/college/football/ratings/fcs/2025/16");
    expect(urls.some((url) => url.includes("/teams/"))).toBe(false);
    expect(urls.some((url) => url.includes("/fbs"))).toBe(false);
  });

  it("is empty without public pools", async () => {
    data.getCachedPublicPools.mockResolvedValue([]);
    expect(await sitemap()).toEqual([]);
  });
});
