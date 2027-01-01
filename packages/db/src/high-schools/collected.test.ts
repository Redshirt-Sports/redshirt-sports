import { describe, expect, it } from "vitest";

import { collectedSchoolName, parseCollectedHighSchools } from "./collected";

describe("collectedSchoolName", () => {
  it.each([
    ["Abbeville", "Abbeville"],
    ["Arlington - 01", "Arlington"],
    ["Central - 41", "Central"],
    ["Tri-city Christian Academy", "Tri-City Christian Academy"],
    ["New Auburn Jr-sr", "New Auburn Junior-Senior"],
    ["Kingdom Academy Of Bluffton", "Kingdom Academy of Bluffton"],
    ["Holbrook Seventh-day School", "Holbrook Seventh-day School"],
    ["Greenwich Country Day", "Greenwich Country Day"],
    ["John A Coleman", "John A Coleman"],
    ["City On A Hill", "City on a Hill"],
    ["Graham School, The", "The Graham School"],
    ["St Paul''s School", "St. Paul's School"],
    ["Manistique Middle And", "Manistique"],
    ["Clallam Bay & Elementary", "Clallam Bay"],
    ["Lanai & Elementary School", "Lanai"],
    ["Dale Co Sch", "Dale County School"],
    ["York HS", "York High School"],
    ["WACO", "WACO"],
    ["Kaimukī", "Kaimukī"],
  ])("writes %s as %s", (raw, name) => {
    expect(collectedSchoolName(raw)).toBe(name);
  });

  it("isn't slowed by a long run of spaces or brackets", () => {
    const started = performance.now();
    collectedSchoolName(`Allen${" ".repeat(100_000)}HS`);
    parse(`${"(".repeat(100_000)},Allen,TX`);
    // Seconds to minutes when a pattern backtracks over it.
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

function parse(...rows: string[]) {
  const { schools, skipped } = parseCollectedHighSchools(
    ["name,city,state,mascot", ...rows.map((row) => `${row},`)].join("\n"),
  );
  return {
    schools: schools.map((s) => `${s.name}, ${s.city} ${s.state}`),
    skipped: skipped.map((s) => [s.name, s.reason]),
  };
}

describe("parseCollectedHighSchools", () => {
  it("keeps one of a school written two ways", () => {
    expect(
      parse(
        "York,Elmhurst,IL",
        "York HS,Elmhurst,IL",
        "St. Mary's,Saint Louis,MO",
        "Saint Marys,St. Louis,MO",
        "York,York,PA",
      ),
    ).toEqual({
      schools: [
        "York, Elmhurst IL",
        "St. Mary's, Saint Louis MO",
        "York, York PA",
      ],
      skipped: [
        ["York HS", "repeated"],
        ["Saint Marys", "repeated"],
      ],
    });
  });

  it("keeps a school apart from the town's high school", () => {
    expect(
      parse("Asheville,Asheville,NC", "Asheville School,Asheville,NC").schools,
    ).toHaveLength(2);
  });

  it("leaves out an extra team, but not a school whose name ends in a color", () => {
    expect(
      parse(
        "IMG Academy Blue,Bradenton,FL",
        "IMG Academy,Bradenton,FL",
        "Hazel Green,Hazel Green,AL",
      ),
    ).toEqual({
      schools: ["IMG Academy, Bradenton FL", "Hazel Green, Hazel Green AL"],
      skipped: [["IMG Academy Blue", "extra_team"]],
    });
  });

  it("leaves out what isn't a high school", () => {
    const { schools, skipped } = parse(
      "Dover Elementary School,Dover,FL",
      "Washington Middle,Pasadena,CA",
      "old - delete,Memphis,TN",
      "Juvenile Detention,Las Vegas,NV",
      "Fisher Middle/High School,Lafitte,LA",
      "Middle Park,Granby,CO",
      "Middle College,Stockton,CA",
    );
    expect(schools).toEqual([
      "Fisher Middle/High School, Lafitte LA",
      "Middle Park, Granby CO",
      "Middle College, Stockton CA",
    ]);
    expect(skipped.map(([, reason]) => reason)).toEqual(
      Array(4).fill("not_a_high_school"),
    );
  });

  it("leaves out schools with no US town", () => {
    expect(
      parse(
        "Kanana Fou,,HI",
        "Raymond (Alberta),Alberta,ND",
        "Leone (American Samoa),Pago Pago,HI",
      ),
    ).toEqual({
      schools: ["Leone, Pago Pago AS"],
      skipped: [
        ["Kanana Fou", "no_us_town"],
        ["Raymond (Alberta)", "no_us_town"],
      ],
    });
  });

  it("keeps what a repeated row adds", () => {
    const { schools } = parseCollectedHighSchools(
      [
        "name,city,state,mascot,website",
        "Ernest Righetti,Santa Maria,CA,,https://a.org",
        "Ernest Righetti,Santa Maria,CA,Warriors,https://b.org",
      ].join("\n"),
    );
    expect(schools).toHaveLength(1);
    expect(schools[0]!.details).toMatchObject({
      mascot: "Warriors",
      website: "https://a.org/",
    });
  });

  it("says which column is missing", () => {
    expect(() => parseCollectedHighSchools("name,town\nAllen,Allen")).toThrow(
      "no city column",
    );
  });
});
