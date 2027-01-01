import { describe, expect, it } from "vitest";

import { readHighSchoolDetails } from "./details";
import type { DirectorySchool } from "./directory";
import { type ListedSchool, planHighSchoolImport } from "./plan";

const school = (
  name: string,
  city: string,
  state: string,
): DirectorySchool => ({
  name,
  city,
  state,
});
let id = 0;
const listed = (
  name: string,
  city: string | null,
  state: string | null,
): ListedSchool => ({ id: ++id, name, city, state });

function plan(directory: DirectorySchool[], list: ListedSchool[]) {
  const result = planHighSchoolImport(directory, list);
  return {
    add: result.add.map((s) => `${s.name}, ${s.city}`),
    matched: result.matched,
    held: result.held.map((h) => [h.reason, h.candidates.map((c) => c.city)]),
    notFound: result.notFound.map((s) => s.name),
  };
}

describe("planHighSchoolImport", () => {
  it("adds new schools once and skips listed ones", () => {
    expect(
      plan(
        [
          school("Moody High School", "Moody", "AL"),
          school("ThunderRidge High School", "St. Louis", "MO"),
          school("Allen High School", "Allen", "TX"),
          school("Allen High School", "ALLEN", "TX"),
        ],
        [
          listed("Moody HS", "Moody", "AL"),
          listed("Thunder Ridge", "Saint Louis", "mo"),
        ],
      ),
    ).toEqual({
      add: ["Allen High School, ALLEN"],
      matched: 2,
      held: [],
      notFound: [],
    });
  });

  it("tells a high school from an academy of the same name", () => {
    expect(
      plan(
        [
          school("Owasso High School", "Owasso", "OK"),
          school("Owasso Preparatory Academy", "Owasso", "OK"),
        ],
        [listed("Owasso", "Owasso", "OK")],
      ),
    ).toMatchObject({
      add: ["Owasso Preparatory Academy, Owasso"],
      matched: 1,
      held: [],
    });
  });

  it("matches two schools of one town to their own entries on a second import", () => {
    const directory = [
      school("Asheville", "Asheville", "NC"),
      school("Asheville School", "Asheville", "NC"),
    ];
    const result = planHighSchoolImport(
      directory.map((s, index) => ({
        ...s,
        details: readHighSchoolDetails((column) =>
          column === "mascot" ? ["Cougars", "Blues"][index]! : "",
        ),
      })),
      [
        { id: 1, name: "Asheville School", city: "Asheville", state: "NC" },
        { id: 2, name: "Asheville", city: "Asheville", state: "NC" },
      ],
    );
    expect(result).toMatchObject({ add: [], matched: 2, held: [] });
    expect(result.details).toMatchObject([
      { id: 1, details: { mascot: "Blues" } },
      { id: 2, details: { mascot: "Cougars" } },
    ]);
  });

  it("still holds every school in another town, however its name is written", () => {
    expect(
      plan(
        [
          school("Riverview", "Riverview", "FL"),
          school("Riverview High School", "Sarasota", "FL"),
        ],
        [listed("Riverview", "Tampa", "FL")],
      ),
    ).toMatchObject({
      add: [],
      held: [["several", ["Riverview", "Sarasota"]]],
    });
  });

  it("holds back a school that may be listed in another town", () => {
    expect(
      plan(
        [
          school("Woodward Academy", "College Park", "GA"),
          school("Woodward Academy", "Woodward", "IA"),
        ],
        [listed("Woodward Academy", "Peachtree City", "GA")],
      ),
    ).toMatchObject({
      add: ["Woodward Academy, Woodward"],
      held: [["other_town", ["College Park"]]],
    });
  });

  it("holds back every school it could be, but not one another school matches", () => {
    const directory = [
      school("Riverview High School", "Riverview", "FL"),
      school("Riverview High School", "Sarasota", "FL"),
    ];
    const tampa = listed("Riverview", "Tampa", "FL");
    expect(plan(directory, [tampa])).toMatchObject({
      add: [],
      held: [["several", ["Riverview", "Sarasota"]]],
    });
    expect(
      plan(directory, [tampa, listed("Riverview HS", "Sarasota", "FL")]),
    ).toMatchObject({ matched: 1, held: [["other_town", ["Riverview"]]] });
  });

  it("holds back a name a word or a typo apart in the same town", () => {
    expect(
      plan(
        [
          school("Oscar F. Smith High School", "Chesapeake", "VA"),
          school("Benedictine High School", "Richmond", "VA"),
        ],
        [
          listed("Oscar Smith", "Chesapeake", "VA"),
          listed("Benedictin", "Richmond", "VA"),
        ],
      ),
    ).toMatchObject({
      add: [],
      held: [
        ["similar_name", ["Chesapeake"]],
        ["similar_name", ["Richmond"]],
      ],
    });
  });

  it("adds McKinney Boyd when McKinney is already matched", () => {
    expect(
      plan(
        [
          school("McKinney High School", "McKinney", "TX"),
          school("McKinney Boyd High School", "McKinney", "TX"),
        ],
        [listed("McKinney", "McKinney", "TX")],
      ),
    ).toMatchObject({ add: ["McKinney Boyd High School, McKinney"], held: [] });
  });

  it("reports schools the directory doesn't have, and checks ones with no state", () => {
    expect(
      plan(
        [school("Mater Dei High School", "Santa Ana", "CA")],
        [
          listed("Brighton Secondary College", "Melbourne", "AUSTRALIA"),
          listed("Mater Dei", null, null),
        ],
      ),
    ).toMatchObject({
      add: [],
      held: [["other_town", ["Santa Ana"]]],
      notFound: ["Brighton Secondary College"],
    });
  });
});

it("hands a matched school's details to the one on the list", () => {
  const details = readHighSchoolDetails((column) =>
    column === "mascot" ? "Eagles" : "",
  );
  const allen = listed("Allen HS", "Allen", "TX");
  expect(
    planHighSchoolImport(
      [{ ...school("Allen", "Allen", "TX"), details }],
      [allen],
    ).details,
  ).toEqual([{ id: allen.id, details }]);
});
