import { describe, expect, it } from "vitest";

import {
  type DuplicatePlayerFacts,
  editDistance,
  firstNamesMatch,
  highSchoolNamesMatch,
  judgeDuplicatePair,
  lastNamesMatch,
} from "./name-match";

// The pairs come from the production duplicate queues (December 2026).

describe("editDistance", () => {
  it("counts edits and gives up past the cap", () => {
    expect(editDistance("malik", "maliek")).toBe(1);
    expect(editDistance("tyrek", "tyrell")).toBe(2);
    expect(editDistance("north", "south", 1)).toBe(2);
  });
});

describe("player names", () => {
  it.each([
    ["Malik", "Maliek"],
    ["Christian", "Khristian"],
    ["Cam", "Cameron"],
    ["Jon", "Jonathan"],
    ["D'Andre", "Dandre"],
  ])("%s and %s can be one first name", (a, b) => {
    expect(firstNamesMatch(a, b)).toBe(true);
  });

  it.each([
    ["DJ", "BJ"],
    ["Ty", "Tyson"],
    ["Liam", "Sam"],
    ["Tyrek", "Tyrell"],
    ["Marshall", "Marcus"],
    ["Byron", "Jackson"],
  ])("%s and %s are different first names", (a, b) => {
    expect(firstNamesMatch(a, b)).toBe(false);
  });

  it.each([
    ["Scott", "Scotti"],
    ["Nunez", "Nunez Perez"],
    ["Newell", "Nowell"],
    ["Smith-Njigba", "Smith Njigba"],
  ])("%s and %s can be one last name", (a, b) => {
    expect(lastNamesMatch(a, b)).toBe(true);
  });

  it.each([
    ["Doe", "Doctor"],
    ["Ford", "Forte"],
    ["Blake", "Blakeslee"],
    ["Riley", "Bailey"],
  ])("%s and %s are different last names", (a, b) => {
    expect(lastNamesMatch(a, b)).toBe(false);
  });
});

const player = (
  overrides: Partial<DuplicatePlayerFacts> = {},
): DuplicatePlayerFacts => ({
  firstName: "Malik",
  lastName: "Richardson",
  hometownCity: null,
  hometownState: null,
  hsGradYear: null,
  highSchoolId: null,
  highSchoolName: null,
  highSchoolCity: null,
  highSchoolState: null,
  ...overrides,
});

describe("judgeDuplicatePair", () => {
  it("needs both names to match, not a shared last name", () => {
    const town = { hometownCity: "Houston", hometownState: "TX" };
    expect(
      judgeDuplicatePair(
        player({ firstName: "DJ", lastName: "Williams", ...town }),
        player({ firstName: "BJ", lastName: "Williams", ...town }),
        false,
      ),
    ).toBeNull();
    expect(
      judgeDuplicatePair(
        player({ firstName: "Michael", lastName: "Doctor", ...town }),
        player({ firstName: "Michael", lastName: "Doe", ...town }),
        false,
      ),
    ).toBeNull();
  });

  it("calls a typo'd name in the same town one person", () => {
    expect(
      judgeDuplicatePair(
        player({ hometownCity: "Houston", hometownState: "TX" }),
        player({
          firstName: "Maliek",
          hometownCity: "houston",
          hometownState: "TX",
        }),
        false,
      ),
    ).toEqual({
      sameHighSchool: false,
      sameHometown: true,
      sameClass: false,
      sameSchool: false,
    });
  });

  it("keeps the same name at two high schools apart, even from one town", () => {
    const town = { hometownCity: "Dallas", hometownState: "TX" };
    expect(
      judgeDuplicatePair(
        player({ ...town, highSchoolId: 50, highSchoolName: "Skyline" }),
        player({ ...town, highSchoolId: 171, highSchoolName: "Kimball" }),
        false,
      ),
    ).toBeNull();
  });

  it("treats two rows for one high school as the same school", () => {
    expect(
      judgeDuplicatePair(
        player({
          highSchoolId: 1,
          highSchoolName: "A.C. Reynolds",
          highSchoolCity: "Asheville",
        }),
        player({
          highSchoolId: 2,
          highSchoolName: "AC Reynolds High School",
          highSchoolCity: "Asheville",
        }),
        false,
      ),
    ).toMatchObject({ sameHighSchool: true });
    // The same name in another town is another school.
    expect(
      judgeDuplicatePair(
        player({
          highSchoolId: 1,
          highSchoolName: "Central",
          highSchoolState: "AZ",
        }),
        player({
          highSchoolId: 2,
          highSchoolName: "Central",
          highSchoolState: "IL",
        }),
        false,
      ),
    ).toBeNull();
  });

  it("keeps hometowns and classes that disagree apart", () => {
    expect(
      judgeDuplicatePair(
        player({ hometownCity: "Houston", hsGradYear: 2025 }),
        player({ hometownCity: "Austin", hsGradYear: 2025 }),
        false,
      ),
    ).toBeNull();
    expect(
      judgeDuplicatePair(
        player({ hsGradYear: 2022 }),
        player({ hsGradYear: 2025 }),
        true,
      ),
    ).toBeNull();
    // A year off is a reclassification, not two people.
    expect(
      judgeDuplicatePair(
        player({ hsGradYear: 2024 }),
        player({ hsGradYear: 2025 }),
        true,
      ),
    ).toMatchObject({ sameSchool: true, sameClass: false });
  });

  it("needs something in common besides the name", () => {
    expect(judgeDuplicatePair(player(), player(), false)).toBeNull();
  });
});

describe("highSchoolNamesMatch", () => {
  it.each([
    ["Brophy College Prep", "Brophy College Preparatory"],
    ["Chicago Hope Academy", "Chicago Hope"],
    ["Glades Central", "Glades Central Community"],
    ["Martin Luther King", "Martin Luther King Jr. Senior"],
    ["St. Vincent-St. Mary HS", "St. Vincent-St. Mary's"],
    ["St. Thomas Aquinas H.S.", "Saint Thomas Aquinas High School"],
    ["Bixby HS", "Bixby"],
    ["A.C. Reynolds", "AC Reynolds"],
  ])("%s and %s are one school", (a, b) => {
    expect(highSchoolNamesMatch(a, b)).toBe("same");
  });

  it("allows a typo in one word", () => {
    expect(
      highSchoolNamesMatch(
        "Benedictine Colege Prep",
        "Benedictine College Prep",
      ),
    ).toBe("similar");
    expect(highSchoolNamesMatch("Bishop Gormon", "Bishop Gorman HS")).toBe(
      "similar",
    );
  });

  it.each([
    ["McKinney", "McKinney Boyd"],
    ["Lee's Summit", "Lee's Summit North"],
    ["Mansfield HS", "Mansfield Summit HS"],
    ["Lee's Summit North", "Lee's Summit West"],
    ["North Shore", "South Shore"],
    ["High School", "Academy"],
  ])("%s and %s are different schools", (a, b) => {
    expect(highSchoolNamesMatch(a, b)).toBeNull();
  });
});
