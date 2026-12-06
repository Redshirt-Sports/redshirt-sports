import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

import {
  bowlEdition,
  bowlGame,
  bowlMatchups,
  bowlModel,
  officialEdition,
} from "@/__tests__/helpers/bowl-fixtures";

const data = vi.hoisted(() => ({
  getBowlAuthors: vi.fn(),
  getCachedPublishedBowlProjection: vi.fn(),
}));

vi.mock("@/lib/sanity-fetch", () => ({ sanityFetchPage: vi.fn() }));
vi.mock("@redshirt-sports/db/queries", () => ({}));
vi.mock("@/lib/bowl-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bowl-data")>()),
  ...data,
}));
vi.mock("@/components/sanity-image", () => ({
  __esModule: true,
  default: ({ alt, loading }: { alt: string; loading?: string }) => (
    <span data-testid="image" data-loading={loading}>
      {alt}
    </span>
  ),
}));
vi.mock("@/components/bowls/bowl-share-actions", () => ({
  BowlShareActions: ({
    subtitle,
    filename,
  }: {
    subtitle: string;
    filename: string;
  }) => (
    <div data-testid="share" data-filename={filename}>
      {subtitle}
    </div>
  ),
}));
vi.mock("@/components/bracket/bracket-edition-picker", () => ({
  BracketEditionPicker: ({
    editions,
    seasons,
    currentHref,
  }: {
    editions: { href: string; label: string }[];
    seasons: { year: number; href: string }[];
    currentHref: string;
  }) => (
    <div data-testid="picker" data-current={currentHref}>
      {seasons.map((season) => `${season.year}=${season.href}`).join(",")}|
      {editions.map((edition) => edition.label).join(",")}
    </div>
  ),
}));
vi.mock("next/link", () => ({
  __esModule: true,
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

import { BowlEmbed } from "@/components/bowls/bowl-embed";
import { BowlExportFrame } from "@/components/bowls/bowl-export-frame";
import { BowlGrid, bowlWhen } from "@/components/bowls/bowl-grid";
import { BowlPageView } from "@/components/bowls/bowl-page-view";
import { BowlSkeleton } from "@/components/bowls/bowl-skeleton";

describe("bowlWhen", () => {
  it("formats a kickoff in Eastern time, a TBA time, and no date", () => {
    expect(bowlWhen(bowlGame())).toBe("Thu, Dec 31 · 3:00 PM EST");
    expect(bowlWhen(bowlGame({ kickoffTimeTba: true }))).toBe(
      "Thu, Dec 31 · Time TBA",
    );
    expect(bowlWhen(bowlGame({ kickoffAt: null }))).toBe("Date TBA");
  });
});

describe("BowlGrid", () => {
  it("shows each bowl, its teams, open spots and declined teams", () => {
    render(<BowlGrid matchups={bowlMatchups()} />);
    const cards = screen
      .getAllByRole("listitem")
      .filter((item) => item.querySelector("h3"));
    expect(cards).toHaveLength(3);

    const citrus = within(cards[0] as HTMLElement);
    expect(citrus.getByText("Citrus Bowl logo")).toBeInTheDocument();
    expect(
      citrus.getByText(/Camping World Stadium, Orlando, Fla\./),
    ).toBeInTheDocument();
    expect(citrus.getByRole("link", { name: "Alabama" })).toHaveAttribute(
      "href",
      "/college/teams/alabama",
    );
    // No team page: plain text.
    expect(citrus.getByText("Rice")).not.toHaveAttribute("href");
    expect(
      citrus.getByText("Replaces Kansas St, who declined"),
    ).toBeInTheDocument();

    const cure = within(cards[1] as HTMLElement);
    expect(cure.getByText("Bowl")).toBeInTheDocument();
    expect(cure.getByText("Date TBA")).toBeInTheDocument();
    expect(cure.getAllByText("TBD")).toHaveLength(1);

    expect(within(cards[2] as HTMLElement).getAllByText("TBD")).toHaveLength(2);
  });

  it("drops links and loads logos at once for the share image", () => {
    render(<BowlGrid matchups={bowlMatchups()} linked={false} eager />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getAllByTestId("image")[0]).toHaveAttribute(
      "data-loading",
      "eager",
    );
  });
});

describe("BowlExportFrame", () => {
  it("puts the title, byline and logo over the grid", () => {
    render(
      <BowlExportFrame
        ref={null}
        matchups={bowlMatchups()}
        title="2026 Bowl Projections"
        subtitle="By Jane Doe"
        logo={{ id: "image-logo" } as never}
      />,
    );
    expect(screen.getByText("2026 Bowl Projections")).toBeInTheDocument();
    expect(screen.getByText("By Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("Redshirt Sports")).toHaveAttribute(
      "data-testid",
      "image",
    );
  });

  it("falls back to the wordmark as text", () => {
    render(
      <BowlExportFrame
        ref={null}
        matchups={[]}
        title="t"
        subtitle="s"
        logo={undefined}
      />,
    );
    expect(screen.getByText("Redshirt Sports").tagName).toBe("SPAN");
    expect(screen.queryByTestId("image")).toBeNull();
  });
});

describe("BowlSkeleton", () => {
  it("draws a card placeholder per bowl row", () => {
    const { container } = render(<BowlSkeleton />);
    expect(container.querySelectorAll(".rounded-lg")).toHaveLength(12);
  });
});

describe("BowlPageView", () => {
  it("shows a writer's projection with byline, note, article and update stamp", () => {
    const edition = bowlEdition({
      publicNote: "Kansas State declined its bid.",
      articleUrl: "https://www.redshirtsports.com/story",
      updatedAt: new Date("2026-12-03T15:00:00Z"),
    });
    render(<BowlPageView model={bowlModel({ edition })} />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "2026 Bowl Projections After Week 14",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Bowl projections")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jane Doe" })).toHaveAttribute(
      "href",
      "/people/jane-doe",
    );
    expect(
      screen.getByText(/Published Dec 1 · Updated Dec 3/),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Kansas State declined its bid."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Read the full breakdown" }),
    ).toHaveAttribute("href", "https://www.redshirtsports.com/story");
    expect(screen.getByTestId("picker")).toHaveAttribute(
      "data-current",
      "/college/football/bowls/2026/projections/jane-doe/week-14",
    );
    expect(screen.getByTestId("picker")).toHaveTextContent(
      "2026=/college/football/bowls/2026,2025=/college/football/bowls/2025|Official lineup,Week 14 projection · Jane Doe",
    );
    expect(screen.getByTestId("share")).toHaveTextContent(
      "By Jane Doe · 1 of 3 matchups set",
    );
    expect(screen.getByTestId("share")).toHaveAttribute(
      "data-filename",
      "redshirt-sports-bowls-2026-week-14-jane-doe",
    );
    expect(screen.getByRole("link", { name: "FBS bracket" })).toHaveAttribute(
      "href",
      "/college/football/playoffs/fbs",
    );
    expect(
      screen.getByRole("link", { name: "the latest season page" }),
    ).toHaveAttribute("href", "/college/football/bowls");
  });

  it("credits Redshirt Sports for the official lineup, with no footnote", () => {
    render(
      <BowlPageView
        model={bowlModel({
          edition: {
            ...officialEdition(),
            updatedAt: new Date("2026-12-01T23:00:00Z"),
          },
          matchups: [],
        })}
      />,
    );
    expect(screen.getByText("Bowl schedule")).toBeInTheDocument();
    expect(
      screen.getByText(/^By Redshirt Sports · Published Dec 1$/),
    ).toBeInTheDocument();
    // Edited later the same day: no separate update stamp.
    expect(screen.queryByText(/Updated/)).toBeNull();
    expect(screen.getByTestId("share")).toHaveAttribute(
      "data-filename",
      "redshirt-sports-bowls-2026",
    );
    expect(screen.getByTestId("share")).toHaveTextContent(
      "By Redshirt Sports · 0 of 0 matchups set",
    );
    expect(screen.queryByRole("link", { name: "FBS bracket" })).toBeNull();
  });

  it("handles a projection whose writer has no author page", () => {
    render(
      <BowlPageView
        model={bowlModel({
          edition: bowlEdition({ author: null, publishedAt: null }),
        })}
      />,
    );
    expect(screen.getByText("By Redshirt Sports")).toBeInTheDocument();
    expect(screen.getByTestId("share")).toHaveTextContent(
      /^1 of 3 matchups set$/,
    );
    expect(screen.getByTestId("share")).toHaveAttribute(
      "data-filename",
      "redshirt-sports-bowls-2026-week-14",
    );
  });
});

describe("BowlEmbed", () => {
  beforeEach(() => {
    data.getBowlAuthors.mockResolvedValue(
      new Map([
        [
          "author-jane",
          {
            id: "author-jane",
            name: "Jane Doe",
            slug: "jane-doe",
            image: null,
          },
        ],
      ]),
    );
  });

  it("renders nothing for a draft or deleted projection", async () => {
    data.getCachedPublishedBowlProjection.mockResolvedValue(null);
    await expect(BowlEmbed({ projectionId: "draft" })).resolves.toBeNull();
  });

  it("shows the grid with a default caption and a link to the page", async () => {
    data.getCachedPublishedBowlProjection.mockResolvedValue({
      projection: bowlEdition({ author: undefined as never }),
      matchups: bowlMatchups(),
    });
    render(await BowlEmbed({ projectionId: "projection-14" }));
    expect(
      screen.getByText("2026 bowls: Week 14 projection · Jane Doe"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View all bowl projections" }),
    ).toHaveAttribute(
      "href",
      "/college/football/bowls/2026/projections/jane-doe/week-14",
    );
  });

  it("uses the editor's caption, and the season page for an unknown writer", async () => {
    data.getCachedPublishedBowlProjection.mockResolvedValue({
      projection: officialEdition(),
      matchups: [],
    });
    render(
      await BowlEmbed({ projectionId: "official", caption: "Final lineup" }),
    );
    expect(screen.getByText("Final lineup")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View all bowl projections" }),
    ).toHaveAttribute("href", "/college/football/bowls/2026");

    data.getCachedPublishedBowlProjection.mockResolvedValue({
      projection: bowlEdition({ authorSanityId: "author-gone" }),
      matchups: [],
    });
    render(await BowlEmbed({ projectionId: "projection-13" }));
    expect(
      screen.getByText("2026 bowls: Week 14 projection"),
    ).toBeInTheDocument();
  });
});
