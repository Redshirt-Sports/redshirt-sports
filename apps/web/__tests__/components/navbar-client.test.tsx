import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  aboutColumn,
  brokenFeatureColumn,
  brokenLink,
  emptyColumn,
  emptyRankingsMenu,
  footballMenu,
  linksRankingsMenu,
  navItems,
  noPollsSportMenu,
  portalColumn,
  rankingsMenu,
  shopLink,
  singleSportRankingsMenu,
  teamsLink,
} from "@/__tests__/helpers/nav-fixtures";
import { sportHubBlurb } from "@/components/chrome/sport-mega-panel";
import {
  headerBreakpoints,
  NavbarClient,
  NavMenuContent,
  navItemHasPanel,
  navItemLabel,
} from "@/components/navbar-client";

const { mockPush, mockUsePathname } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockUsePathname: vi.fn(() => "/"),
}));

vi.mock("next/navigation", () => ({
  usePathname: mockUsePathname,
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("next/link", () => ({
  __esModule: true,
  default: ({
    children,
    href,
    prefetch: _prefetch,
    ...props
  }: {
    children: React.ReactNode;
    href: string;
    prefetch?: boolean;
  } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/logo", () => ({
  Logo: ({ alt }: { alt?: string | null }) => <div>{alt}</div>,
}));

vi.mock("@/features/search/components/search-bar", () => ({
  SearchBar: ({ placeholder }: { placeholder?: string }) => (
    <input aria-label={placeholder ?? "search"} />
  ),
}));

vi.mock("@/components/mode-toggle", () => ({
  ModeToggle: () => <button type="button">Toggle theme</button>,
}));

const settingsData = {
  siteBrand: "Redshirt Sports",
  logo: { alt: "Logo" },
} as never;

function renderNav(items = navItems) {
  return render(<NavbarClient items={items} settingsData={settingsData} />);
}

describe("navItemLabel", () => {
  it("labels every item type", () => {
    expect(navItemLabel(footballMenu)).toBe("College Football");
    expect(navItemLabel(noPollsSportMenu)).toBe("WBB Hoops");
    expect(navItemLabel(rankingsMenu)).toBe("Rankings");
    expect(navItemLabel(aboutColumn)).toBe("About");
    expect(navItemLabel(emptyColumn)).toBe("");
    expect(navItemLabel(teamsLink)).toBe("Teams");
    expect(navItemLabel(brokenLink)).toBe("");
  });
});

describe("navItemHasPanel", () => {
  it("opens panels only for items with something to show", () => {
    expect(navItemHasPanel(footballMenu)).toBe(true);
    expect(navItemHasPanel(rankingsMenu)).toBe(true);
    expect(navItemHasPanel(emptyRankingsMenu)).toBe(false);
    expect(navItemHasPanel(aboutColumn)).toBe(true);
    expect(navItemHasPanel(emptyColumn)).toBe(false);
    expect(navItemHasPanel(portalColumn)).toBe(true);
    expect(navItemHasPanel(brokenFeatureColumn)).toBe(false);
    expect(navItemHasPanel(teamsLink)).toBe(false);
  });
});

describe("NavMenuContent", () => {
  it("renders nothing for a plain link", () => {
    const { container } = render(<NavMenuContent item={teamsLink} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("sportHubBlurb", () => {
  it("summarizes the menu's divisions", () => {
    expect(sportHubBlurb([])).toBe("Every story, all season long.");
    expect(sportHubBlurb(["Mid-Major"])).toBe("Every story from Mid-Major.");
    expect(sportHubBlurb(["FCS", "FBS", "D2"])).toBe(
      "Every story from FCS, FBS and D2.",
    );
  });
});

describe("NavbarClient", () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue("/");
  });

  it("pairs every hidden control with one shown at the same width", () => {
    // "lg:hidden" pairs with "hidden lg:flex": same breakpoint, opposite state.
    const shownFrom = (cls: string) => cls.match(/\b(\w+):flex\b/)?.[1];
    const hiddenFrom = (cls: string) => cls.match(/\b(\w+):hidden\b/)?.[1];
    expect(hiddenFrom(headerBreakpoints.menuButton)).toBe(
      shownFrom(headerBreakpoints.desktopNav),
    );
    expect(headerBreakpoints.desktopNav).toMatch(/^hidden /);
    expect(hiddenFrom(headerBreakpoints.searchButton)).toBe(
      shownFrom(headerBreakpoints.searchField),
    );
    expect(headerBreakpoints.searchField).toMatch(/^hidden /);

    const { container } = renderNav();
    expect(screen.getByRole("button", { name: "Open menu" })).toHaveClass(
      headerBreakpoints.menuButton,
    );
    expect(
      screen.getByRole("navigation", { name: "Site" }).parentElement,
    ).toHaveClass(...headerBreakpoints.desktopNav.split(" "));
    expect(screen.getByRole("link", { name: "Search" })).toHaveClass(
      headerBreakpoints.searchButton,
    );
    // Rendered on the server for every width, so nothing swaps in later.
    expect(container.querySelector(".animate-pulse")).toBeNull();
    expect(
      screen.getAllByRole("button", { name: "Toggle theme" }),
    ).toHaveLength(1);
  });

  it("renders desktop triggers and links in editor order", () => {
    renderNav();

    const nav = screen.getByRole("navigation", { name: "Site" });
    const labels = [...nav.querySelectorAll("button, a")].map((el) =>
      el.textContent?.trim(),
    );
    expect(labels).toEqual([
      "College Football",
      "WBB Hoops",
      "Rankings",
      "About",
      "Teams",
      "Shop",
    ]);
    expect(within(nav).getByRole("link", { name: "Teams" })).toHaveAttribute(
      "href",
      "/college/teams",
    );
    expect(within(nav).getByRole("link", { name: "Shop" })).toHaveAttribute(
      "target",
      "_blank",
    );
    expect(
      within(nav).getByRole("link", { name: "Teams" }),
    ).not.toHaveAttribute("target");
    expect(screen.getByLabelText("Search Redshirt Sports")).toBeInTheDocument();
  });

  async function openMenu(name: string) {
    const user = userEvent.setup();
    const trigger = screen.getByRole("button", { name });
    await user.click(trigger);
    return waitFor(() => {
      const menu = document.getElementById(
        trigger.getAttribute("aria-controls") ?? "",
      );
      if (!menu) throw new Error(`The ${name} menu hasn't opened`);
      return menu;
    });
  }

  it("opens a sport menu with the hub card, polls, and division pills", async () => {
    renderNav();

    const menu = await openMenu("College Football");

    expect(
      within(menu).getByRole("link", { name: /News hub\s*College Football/ }),
    ).toHaveAttribute("href", "/college/football/news");
    expect(within(menu).getByText("Every story from FBS.")).toBeInTheDocument();
    expect(
      within(menu).getByRole("link", { name: /FBS Top 25/ }),
    ).toHaveAttribute("href", "/college/football/rankings/fbs");
    expect(
      within(menu).getByRole("link", { name: "All rankings" }),
    ).toHaveAttribute("href", "/college/football/rankings");
    expect(within(menu).getByRole("link", { name: "FBS" })).toHaveAttribute(
      "href",
      "/college/football/news/fbs",
    );
    expect(within(menu).queryByText("Broken")).toBeNull();
  });

  it("shows only the hub card for a sport without polls or divisions", async () => {
    renderNav();

    const menu = await openMenu("WBB Hoops");

    expect(
      within(menu).getByText("Every story, all season long."),
    ).toBeInTheDocument();
    expect(within(menu).queryByText("Top 25")).toBeNull();
    expect(within(menu).queryByText("News by division")).toBeNull();
  });

  it("opens the rankings menu grouped by sport", async () => {
    renderNav();

    const menu = await openMenu("Rankings");

    expect(
      within(menu).getByRole("link", { name: /Mid-Major Top 25/ }),
    ).toHaveAttribute("href", "/college/mens-basketball/rankings/mid-major");
    expect(
      within(menu).getByRole("link", { name: "All Men's Basketball rankings" }),
    ).toHaveAttribute("href", "/college/mens-basketball/rankings");
    expect(within(menu).queryByText("Women's Basketball")).toBeNull();
  });

  it("uses a narrow rankings menu for a single sport", async () => {
    renderNav([singleSportRankingsMenu]);

    const menu = await openMenu("Polls");

    expect(
      within(menu).getByRole("link", { name: /FCS Top 25/ }),
    ).toHaveAttribute("href", "/college/football/rankings/fcs");
  });

  it("adds editor links to each sport's rankings section", async () => {
    renderNav([linksRankingsMenu]);

    const menu = await openMenu("Rankings");

    const ratings = within(menu).getByRole("link", {
      name: /FCS Ratings & SOS/,
    });
    expect(ratings).toHaveAttribute("href", "/college/football/ratings/fcs");
    expect(ratings).toHaveTextContent("Computer ratings, FCS games only");
    expect(ratings).not.toHaveAttribute("target");
    expect(
      within(menu).getByRole("link", { name: "How the ratings work" }),
    ).toHaveAttribute("target", "_blank");

    // Links follow the polls and come before "All … rankings".
    const names = within(menu)
      .getAllByRole("link")
      .map((link) => link.textContent);
    expect(
      names.findIndex((name) => name?.includes("FCS Top 25")),
    ).toBeLessThan(
      names.findIndex((name) => name?.includes("FCS Ratings & SOS")),
    );
    expect(
      names.findIndex((name) => name?.includes("How the ratings work")),
    ).toBeLessThan(
      names.findIndex((name) =>
        name?.includes("All College Football rankings"),
      ),
    );

    // A sport with only links still gets a section, without "All … rankings".
    expect(within(menu).getByText("Women's Basketball")).toBeInTheDocument();
    expect(
      within(menu).getByRole("link", { name: "WBB Bracketology" }),
    ).toHaveAttribute("href", "/college/womens-basketball/bracketology");
    expect(
      within(menu).queryByRole("link", {
        name: "All Women's Basketball rankings",
      }),
    ).toBeNull();

    // No URL, or a sport that isn't in the menu: dropped.
    expect(within(menu).queryByText("No URL")).toBeNull();
    expect(within(menu).queryByText("Not In Menu")).toBeNull();
  });

  it("opens a link column with descriptions and new-tab links", async () => {
    renderNav();

    const menu = await openMenu("About");

    expect(within(menu).getByText("Who we are")).toBeInTheDocument();
    expect(
      within(menu).getByRole("link", { name: /Follow on X/ }),
    ).toHaveAttribute("target", "_blank");
    expect(within(menu).queryByText("Broken")).toBeNull();
  });

  it("uses a single-column dropdown for short link columns", async () => {
    renderNav([
      {
        ...aboutColumn,
        links: [...aboutColumn.links, ...aboutColumn.links.slice(0, 2)].map(
          (link, index) => ({ ...link, _key: `k${index}` }),
        ),
      },
    ] as never);

    const wide = await openMenu("About");
    expect(within(wide).getAllByRole("link")).toHaveLength(4);
  });

  it("lists every link in a short column", async () => {
    renderNav([{ ...aboutColumn, _key: "col-short", title: "Short" }] as never);

    const short = await openMenu("Short");
    expect(within(short).getAllByRole("link")).toHaveLength(2);
  });

  it("opens a column with a feature card and sectioned links", async () => {
    renderNav([portalColumn] as never);

    const menu = await openMenu("Transfer Portal");

    const card = within(menu).getByRole("link", { name: /All portal moves/ });
    expect(card).toHaveAttribute("href", "/transfer-portal");
    expect(card).toHaveTextContent("Tracker");
    expect(card).toHaveTextContent("Every portal move, all sports.");

    // Grouped by section, in the order each section first appears.
    expect(
      within(menu)
        .getAllByRole("link")
        .slice(1)
        .map((link) => link.getAttribute("href")),
    ).toEqual([
      "/college/football/transfer-portal",
      "/college/mens-basketball/transfer-portal",
      "/transfer-portal/submit",
    ]);
    expect(within(menu).getAllByText("By sport")).toHaveLength(1);
  });

  it("shows only a bare feature card's title, opening in a new tab", async () => {
    const user = userEvent.setup();
    const bareFeature = {
      ...portalColumn,
      _key: "col-bare",
      title: "Bare",
      feature: {
        kicker: null,
        title: " Partner tracker ",
        description: null,
        linkText: null,
        openInNewTab: true,
        href: "https://partner.example.com",
      },
      links: [],
    };
    renderNav([bareFeature] as never);

    const menu = await openMenu("Bare");
    const card = within(menu).getByRole("link");
    expect(card).toHaveTextContent(/^Partner tracker$/);
    expect(card).toHaveAttribute("target", "_blank");

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = await screen.findByRole("dialog");
    expect(
      within(sheet).getByRole("link", { name: "Partner tracker" }),
    ).toHaveAttribute("target", "_blank");
  });

  it("lists a column's feature link first in the mobile sheet", async () => {
    const user = userEvent.setup();
    renderNav([portalColumn, brokenFeatureColumn] as never);

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = await screen.findByRole("dialog");

    expect(
      within(sheet).getByRole("link", { name: "All portal moves" }),
    ).toHaveAttribute("href", "/transfer-portal");
    expect(within(sheet).queryByText("Broken Feature")).toBeNull();
  });

  it("renders every item in the mobile sheet", async () => {
    const user = userEvent.setup();
    renderNav();

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = await screen.findByRole("dialog");

    expect(
      within(sheet).getByRole("link", { name: "All College Football news" }),
    ).toHaveAttribute("href", "/college/football/news");
    expect(
      within(sheet).getByRole("link", { name: "FBS news" }),
    ).toHaveAttribute("href", "/college/football/news/fbs");
    expect(
      within(sheet).getByRole("link", { name: "College Football FBS Top 25" }),
    ).toHaveAttribute("href", "/college/football/rankings/fbs");
    expect(
      within(sheet).getByRole("link", { name: "Follow on X" }),
    ).toHaveAttribute("target", "_blank");
    expect(
      within(sheet).getByRole("link", { name: "About Us" }),
    ).not.toHaveAttribute("target");
    expect(within(sheet).getByRole("link", { name: "Shop" })).toHaveAttribute(
      "target",
      "_blank",
    );
    expect(within(sheet).getByRole("link", { name: "Teams" })).toHaveAttribute(
      "href",
      "/college/teams",
    );
    expect(within(sheet).queryByText("Empty Rankings")).toBeNull();
    expect(within(sheet).queryByText("Nothing")).toBeNull();

    await user.click(within(sheet).getByRole("link", { name: "Teams" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("labels an untitled column with an empty heading in the mobile sheet", async () => {
    const user = userEvent.setup();
    renderNav([{ ...aboutColumn, _key: "col-untitled", title: null }] as never);

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = await screen.findByRole("dialog");

    expect(
      within(sheet).getByRole("link", { name: "About Us" }),
    ).toBeInTheDocument();
  });

  it("omits the sport name in a single-sport mobile rankings menu", async () => {
    const user = userEvent.setup();
    renderNav([singleSportRankingsMenu, shopLink]);

    await user.click(screen.getByRole("button", { name: "Open menu" }));

    expect(
      await screen.findByRole("link", { name: "FCS Top 25" }),
    ).toHaveAttribute("href", "/college/football/rankings/fcs");
  });

  it("lists rankings menu links in the mobile sheet", async () => {
    const user = userEvent.setup();
    renderNav([linksRankingsMenu]);

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = await screen.findByRole("dialog");

    expect(
      within(sheet).getByRole("link", { name: "FCS Ratings & SOS" }),
    ).toHaveAttribute("href", "/college/football/ratings/fcs");
    expect(
      within(sheet).getByRole("link", { name: "How the ratings work" }),
    ).toHaveAttribute("target", "_blank");
    expect(
      within(sheet).getByRole("link", { name: "FCS Ratings & SOS" }),
    ).not.toHaveAttribute("target");
    expect(
      within(sheet).getByRole("link", { name: "WBB Bracketology" }),
    ).toBeInTheDocument();
    expect(within(sheet).queryByText("No URL")).toBeNull();
  });

  it("shows the mobile search control when the menu is closed", () => {
    renderNav();
    expect(screen.getByRole("link", { name: "Search" })).toHaveAttribute(
      "href",
      "/search",
    );
  });

  it("searches from the mobile sheet and closes it", async () => {
    const user = userEvent.setup();
    renderNav();
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = await screen.findByRole("dialog");
    const field = within(sheet).getByRole("searchbox", {
      name: "Search Redshirt Sports",
    });

    await user.type(field, "   {Enter}");
    expect(mockPush).not.toHaveBeenCalled();

    await user.clear(field);
    await user.type(field, " north dakota {Enter}");
    expect(mockPush).toHaveBeenCalledWith("/search?q=north%20dakota");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("has a close button in the mobile sheet", async () => {
    const user = userEvent.setup();
    renderNav();
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("uses site title when site brand is missing", () => {
    render(
      <NavbarClient
        items={navItems}
        settingsData={{ siteTitle: "Fallback Title" } as never}
      />,
    );
    expect(screen.getByText("Fallback Title")).toBeInTheDocument();
  });

  it("falls back to the default brand label when settings are sparse", () => {
    render(<NavbarClient items={navItems} settingsData={{} as never} />);
    expect(screen.getByText("Redshirt Sports")).toBeInTheDocument();
  });

  it("closes the mobile sheet when the pathname changes", async () => {
    const user = userEvent.setup();
    const { rerender } = renderNav();

    await user.click(screen.getByRole("button", { name: "Open menu" }));
    expect(await screen.findByRole("dialog")).toHaveAttribute("data-open");

    mockUsePathname.mockReturnValue("/college/football/news");
    rerender(
      <NavbarClient items={[...navItems]} settingsData={settingsData} />,
    );

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
