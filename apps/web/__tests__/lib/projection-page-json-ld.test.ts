import { bowlEdition } from "@/__tests__/helpers/bowl-fixtures";
import { bracketEdition } from "@/__tests__/helpers/bracket-fixtures";

vi.mock("@/lib/sanity-fetch", () => ({ sanityFetchPage: vi.fn() }));
vi.mock("@redshirt-sports/db/queries", () => ({}));
vi.mock("@/lib/get-base-url", () => ({
  getBaseUrl: () => "https://www.redshirtsports.com",
}));

import { bowlPageJsonLd } from "@/features/bowls/bowl-json-ld";
import { bowlSeasonPath } from "@/features/bowls/bowls-queries";
import { bracketPageJsonLd } from "@/features/brackets/bracket-json-ld";
import { bracketSeasonPath } from "@/features/brackets/brackets-queries";

const SITE = "https://www.redshirtsports.com";

type Crumb = { name: string; item: string };
function crumbs(data: unknown) {
  return (
    data as { breadcrumb: { itemListElement: Crumb[] } }
  ).breadcrumb.itemListElement.map(({ name, item }) => [
    name,
    item.replace(SITE, ""),
  ]);
}

const PLAYOFFS = "/college/football/playoffs/fcs";
const BOWLS = "/college/football/bowls";

describe("bracketPageJsonLd", () => {
  const edition = bracketEdition();

  it("ends the landing page's trail at the division's playoffs", () => {
    const data = bracketPageJsonLd(edition, PLAYOFFS);
    expect(data["@type"]).toBe("WebPage");
    expect(data.name).toBe("2026 FCS Playoff Bracket Projection After Week 7");
    expect(crumbs(data)).toEqual([
      ["Home", ""],
      ["College Football", "/college/football/news"],
      ["FCS Playoffs", PLAYOFFS],
    ]);
  });

  it("adds the season on a season page", () => {
    expect(
      crumbs(bracketPageJsonLd(edition, `${PLAYOFFS}/2026`)).at(-1),
    ).toEqual(["2026", `${PLAYOFFS}/2026`]);
  });

  it("adds the season and week on a projection page", () => {
    const path = `${PLAYOFFS}/2026/projections/week-7`;
    expect(crumbs(bracketPageJsonLd(edition, path)).slice(-2)).toEqual([
      ["2026", `${PLAYOFFS}/2026`],
      ["Week 7 projection", path],
    ]);
  });

  it("has no division segment for a division-less format", () => {
    const data = bracketPageJsonLd(
      bracketEdition({ divisionSlug: null }),
      "/college/football/playoffs/",
    );
    expect(crumbs(data).at(-1)?.[0]).toBe(" Playoffs");
  });
});

describe("bowlPageJsonLd", () => {
  it("ends the landing page's trail at Bowls", () => {
    expect(crumbs(bowlPageJsonLd(bowlEdition(), BOWLS))).toEqual([
      ["Home", ""],
      ["College Football", "/college/football/news"],
      ["Bowls", BOWLS],
    ]);
  });

  it("adds the season on a season page", () => {
    expect(
      crumbs(bowlPageJsonLd(bowlEdition(), `${BOWLS}/2026`)).at(-1),
    ).toEqual(["2026", `${BOWLS}/2026`]);
  });

  it("names the writer's week on a projection page", () => {
    const path = `${BOWLS}/2026/projections/jane-doe/week-14`;
    expect(crumbs(bowlPageJsonLd(bowlEdition(), path)).slice(-2)).toEqual([
      ["2026", `${BOWLS}/2026`],
      ["Week 14 by Jane Doe", path],
    ]);
  });

  it("leaves the byline off when the writer has no author page", () => {
    const path = `${BOWLS}/2026/projections/gone/week-14`;
    expect(
      crumbs(bowlPageJsonLd(bowlEdition({ author: null }), path)).at(-1),
    ).toEqual(["Week 14", path]);
  });
});

describe("season canonicals", () => {
  it("points the newest season at the landing page, older ones at themselves", () => {
    const edition = bracketEdition();
    expect(bracketSeasonPath({ edition, seasons: [2026, 2025] })).toBe(
      PLAYOFFS,
    );
    expect(bracketSeasonPath({ edition, seasons: [2027, 2026] })).toBe(
      `${PLAYOFFS}/2026`,
    );
    expect(
      bracketSeasonPath({
        edition: bracketEdition({ divisionSlug: null }),
        seasons: [2026],
      }),
    ).toBe("/college/football/playoffs/");

    expect(
      bowlSeasonPath({ edition: bowlEdition(), seasons: [2026, 2025] }),
    ).toBe(BOWLS);
    expect(
      bowlSeasonPath({ edition: bowlEdition(), seasons: [2027, 2026] }),
    ).toBe(`${BOWLS}/2026`);
  });
});
