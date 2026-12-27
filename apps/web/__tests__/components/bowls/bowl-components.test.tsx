import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

import {
  bowlEdition,
  bowlGame,
  bowlMatchups,
  bowlModel,
  bowlPick,
  bowlTeam,
  officialEdition,
} from "@/__tests__/helpers/bowl-fixtures";

const data = vi.hoisted(() => ({
  getBowlAuthors: vi.fn(),
  getCachedPublishedBowlProjection: vi.fn(),
}));

vi.mock("@/lib/sanity-fetch", () => ({ sanityFetchPage: vi.fn() }));
vi.mock("@redshirt-sports/db/queries", () => ({}));
vi.mock("@/features/bowls/bowls-queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/bowls/bowls-queries")>()),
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
vi.mock("@/features/bowls/components/bowl-share-actions", () => ({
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
vi.mock("@/features/brackets/components/bracket-edition-picker", () => ({
  BracketEditionPicker: ({
    editions,
    seasons,
    currentHref,
    editionLabel,
  }: {
    editions: { href: string; label: string }[];
    seasons: { year: number; href: string }[];
    currentHref: string;
    editionLabel: string;
  }) => (
    <div
      data-testid="picker"
      data-current={currentHref}
      data-label={editionLabel}
    >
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

import { BowlEmbed } from "@/features/bowls/components/bowl-embed";
import { BowlExportFrame } from "@/features/bowls/components/bowl-export-frame";
import { BowlGrid, bowlWhen } from "@/features/bowls/components/bowl-grid";
import { BowlPageView } from "@/features/bowls/components/bowl-page-view";
import { BowlSkeleton } from "@/features/bowls/components/bowl-skeleton";
import {
  BowlSlate,
  groupBowlsByDay,
} from "@/features/bowls/components/bowl-slate";

/** A stat's value by its label in the masthead. */
function stat(label: string) {
  return screen.getByText(label).nextElementSibling?.textContent;
}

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
    expect(cure.queryByTestId("image")).toBeNull();
    expect(cure.getByText("Date TBA")).toBeInTheDocument();
    expect(cure.getAllByText("TBD")).toHaveLength(1);

    expect(within(cards[2] as HTMLElement).getAllByText("TBD")).toHaveLength(2);
  });

  it("names the playoff round a bowl hosts", () => {
    const [citrus] = bowlMatchups();
    render(
      <BowlGrid
        matchups={[
          {
            ...citrus!,
            game: { ...citrus!.game, playoffRound: "quarterfinal" },
          },
        ]}
      />,
    );
    expect(screen.getByText(/· CFP Quarterfinal ·/)).toBeInTheDocument();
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
  it("draws the masthead and a few days of games", () => {
    const { container } = render(<BowlSkeleton />);
    // Three days of one, two and three games under the masthead.
    expect(container.querySelectorAll(".border-t-2")).toHaveLength(3);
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

    expect(stat("Bowls")).toBe("3");
    expect(stat("Matchups set")).toBe("1/3");
    expect(stat("Opt-outs")).toBe("1");
    expect(stat("First kickoff")).toBe("Dec 31");
  });

  it("counts teams new since the writer's last week and marks them", () => {
    const since = bowlEdition({ id: "projection-13", weekNumber: 13 });
    render(
      <BowlPageView
        model={bowlModel({
          changes: { since, keys: ["game-citrus:Rice"] },
        })}
      />,
    );
    expect(stat("New since Week 13")).toBe("1");
    expect(screen.getByTestId("picker")).toHaveAttribute(
      "data-label",
      "Projection",
    );
    // One badge, and the footnote that explains it.
    expect(screen.getAllByText("New")).toHaveLength(2);
    expect(
      screen.getByRole("link", { name: "the Week 13 projection" }),
    ).toHaveAttribute(
      "href",
      "/college/football/bowls/2026/projections/jane-doe/week-13",
    );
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
    expect(screen.getByTestId("picker")).toHaveAttribute(
      "data-label",
      "Lineup",
    );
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
    expect(stat("First kickoff")).toBe("TBA");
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

describe("BowlSlate", () => {
  it("groups bowls by Eastern date, earliest first, undated last", () => {
    const [citrus, cure, gasparilla] = bowlMatchups();
    // Late on Dec 31 in Eastern time is Jan 1 in UTC: still Dec 31.
    const lateCitrus = {
      ...citrus!,
      game: { ...citrus!.game, kickoffAt: new Date("2027-01-01T03:30:00Z") },
    };
    expect(
      groupBowlsByDay([cure!, lateCitrus, gasparilla!]).map((day) => [
        day.key,
        day.matchups.length,
      ]),
    ).toEqual([
      ["2026-12-20", 1],
      ["2026-12-31", 1],
      ["tba", 1],
    ]);
  });

  it("shows times, open spots, replacements and new teams", () => {
    render(
      <BowlSlate
        matchups={bowlMatchups()}
        newKeys={new Set(["game-citrus:Rice"])}
      />,
    );
    expect(
      screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
    ).toEqual(["Dec 20", "Dec 31", "TBA"]);
    expect(screen.getAllByText("1 game")).toHaveLength(3);
    const citrus = screen
      .getByRole("heading", { name: "Citrus Bowl" })
      .closest("li") as HTMLElement;
    expect(citrus).toHaveAttribute("data-changed", "true");
    expect(within(citrus).getByText("3:00")).toBeInTheDocument();
    expect(within(citrus).getByText("PM ET")).toBeInTheDocument();
    expect(within(citrus).getByText("SEC vs. Big Ten")).toBeInTheDocument();
    expect(within(citrus).getByText("New")).toBeInTheDocument();
    expect(within(citrus).getByText("Kansas St").tagName).toBe("S");
    expect(within(citrus).getByText("vs")).toBeInTheDocument();
    expect(
      within(citrus).getByRole("link", { name: "Alabama" }),
    ).toHaveAttribute("href", "/college/teams/alabama");

    const cure = screen
      .getByRole("heading", { name: "Cure Bowl" })
      .closest("li") as HTMLElement;
    expect(cure).not.toHaveAttribute("data-changed");
    expect(within(cure).getByText("TBA")).toBeInTheDocument();
    expect(within(cure).getAllByText("Open spot")).toHaveLength(1);
    expect(within(cure).queryByText("Cure Bowl logo")).toBeNull();
    expect(screen.getAllByText("Open spot")).toHaveLength(3);
  });

  it("counts a day's games and handles a declined home team and no tie-ins", () => {
    const [citrus] = bowlMatchups();
    const early = {
      game: {
        ...citrus!.game,
        id: "game-early",
        name: "Early Bowl",
        tieIns: [],
        kickoffAt: new Date("2026-12-31T17:00:00Z"),
      },
      a: bowlPick("game-early", "a", bowlTeam("Utah"), bowlTeam("BYU")),
      b: null,
    };
    render(<BowlSlate matchups={[early, citrus!]} />);
    expect(screen.getByText("2 games")).toBeInTheDocument();
    const row = screen
      .getByRole("heading", { name: "Early Bowl" })
      .closest("li") as HTMLElement;
    expect(within(row).getByText("BYU").tagName).toBe("S");
    expect(within(row).getByText("12:00")).toBeInTheDocument();
    expect(within(row).queryByText(/ vs\. /)).toBeNull();
  });

  it("labels a bowl hosting a playoff game", () => {
    const [citrus] = bowlMatchups();
    render(
      <BowlSlate
        matchups={[
          { ...citrus!, game: { ...citrus!.game, playoffRound: "semifinal" } },
        ]}
      />,
    );
    expect(screen.getByText("CFP Semifinal")).toBeInTheDocument();
  });

  it("keeps dates above games in articles, with no links when asked", () => {
    render(
      <BowlSlate matchups={bowlMatchups()} compact linked={false} eager />,
    );
    expect(screen.queryByText("vs")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getAllByTestId("image")[0]).toHaveAttribute(
      "data-loading",
      "eager",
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
