import { describe, expect, it } from "vitest";

import { directoryCity, expandSchoolName } from "./directory";

describe("expandSchoolName", () => {
  it.each([
    ["Allen H S", "Allen High School"],
    ["Albemarle High", "Albemarle High School"],
    ["Danville Area SHS", "Danville Area Senior High School"],
    ["Reynolds JSHS", "Reynolds Junior-Senior High School"],
    ["Raft River Jr/Sr High School", "Raft River Junior-Senior High School"],
    ["Lincoln High - 01", "Lincoln High School"],
    ["Opportunity Charter School (the)", "The Opportunity Charter School"],
    ["Hakipuu PCS", "Hakipuu Public Charter School"],
    ["Youth Co-Op Preparatory", "Youth Co-Op Preparatory"],
  ])("writes %s as %s", (raw, name) => {
    expect(expandSchoolName(raw)).toBe(name);
  });
});

describe("directoryCity", () => {
  it.each([
    ["ST LOUIS", "St. Louis"],
    ["MCKINNEY", "McKinney"],
    ["COEUR D'ALENE", "Coeur D'Alene"],
    ["TRUTH OR CONSEQUENCES", "Truth Or Consequences"],
    ["KING OF PRUSSIA", "King of Prussia"],
    ["Mc Rae Helena", "McRae Helena"],
    ["Charlotte C H", "Charlotte Court House"],
    ["Clinton Twp", "Clinton Township"],
  ])("writes %s as %s", (raw, city) => {
    expect(directoryCity(raw)).toBe(city);
  });
});
