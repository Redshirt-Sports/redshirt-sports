import { afterEach, describe, expect, it, vi } from "vitest";

import {
  directoryCity,
  directorySchoolName,
  fetchPublicHighSchools,
  parsePrivateHighSchools,
} from "./directory";

afterEach(() => vi.unstubAllGlobals());

describe("directorySchoolName", () => {
  it.each([
    ["ALLEN H S", "Allen High School"],
    ["Albemarle High", "Albemarle High School"],
    ["WOODLAND HS", "Woodland High School"],
    ["Danville Area SHS", "Danville Area Senior High School"],
    ["Reynolds JSHS", "Reynolds Junior-Senior High School"],
    ["RAFT RIVER JR/SR HIGH SCHOOL", "Raft River Junior-Senior High School"],
    ["Lincoln High - 01", "Lincoln High School"],
    ["OPPORTUNITY CHARTER SCHOOL (THE)", "The Opportunity Charter School"],
    ["MCKINNEY H S", "McKinney High School"],
    ["ST JOHN'S SCHOOL OF THE ARTS", "St. John's School of the Arts"],
    ["O'CONNOR H S", "O'Connor High School"],
    ["KIPP HOUSTON H S", "KIPP Houston High School"],
    ["SETON-LASALLE HIGH SCHOOL", "Seton-Lasalle High School"],
    ["J.F. KENNEDY HIGH SCHOOL", "J.F. Kennedy High School"],
    ["BASIS Mesa", "BASIS Mesa"],
    ["Youth Co-Op Preparatory", "Youth Co-Op Preparatory"],
  ])("writes %s as %s", (raw, name) => {
    expect(directorySchoolName(raw)).toBe(name);
  });
});

describe("directoryCity", () => {
  it.each([
    ["ST LOUIS", "St. Louis"],
    ["Mc Rae Helena", "McRae Helena"],
    ["Charlotte C H", "Charlotte Court House"],
    ["Clinton Twp", "Clinton Township"],
  ])("writes %s as %s", (raw, city) => {
    expect(directoryCity(raw)).toBe(city);
  });
});

describe("parsePrivateHighSchools", () => {
  const header = "PINST,P300,PCITY,PSTABB,PL_CIT,PL_STABB";

  it("keeps schools with 12th graders, at their own address", () => {
    const csv = [
      header,
      "DEMATHA CATHOLIC HIGH SCHOOL,184,HYATTSVILLE,MD,,",
      "ST ANN SCHOOL,,RENO,NV,,",
      "ZERO ACADEMY,0,RENO,NV,,",
      "HILL SCHOOL,12,DUNDEE,NY,PENN YAN,NY",
    ].join("\n");
    expect(parsePrivateHighSchools(csv)).toEqual([
      {
        name: "Dematha Catholic High School",
        city: "Hyattsville",
        state: "MD",
        source: "private",
      },
      {
        name: "Hill School",
        city: "Penn Yan",
        state: "NY",
        source: "private",
      },
    ]);
  });

  it("refuses a file without the columns it needs", () => {
    expect(() => parsePrivateHighSchools("PINST,PCITY\nA,B")).toThrow("P300");
  });
});

describe("fetchPublicHighSchools", () => {
  function stubService(total: number, served = total) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const params = new URL(url).searchParams;
        if (params.get("returnCountOnly"))
          return Response.json({ count: total });
        const offset = Number(params.get("resultOffset"));
        const size = Math.min(1000, Math.max(served - offset, 0));
        return Response.json({
          features: Array.from({ length: size }, (_, i) => ({
            attributes: {
              SCH_NAME: `School ${offset + i}`,
              LCITY: "RENO",
              LSTATE: "NV ",
            },
          })),
        });
      }),
    );
  }

  it("reads every page", async () => {
    stubService(5200);
    const schools = await fetchPublicHighSchools();
    expect(new Set(schools.map((school) => school.name)).size).toBe(5200);
    expect(schools[0]).toEqual({
      name: "School 0",
      city: "Reno",
      state: "NV",
      source: "public",
    });
  });

  it("fails rather than return part of the list", async () => {
    stubService(2500, 1800);
    await expect(fetchPublicHighSchools()).rejects.toThrow("1800 of 2500");
  });

  it("fails on an error sent with a 200", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: { message: "down" } })),
    );
    await expect(fetchPublicHighSchools()).rejects.toThrow("NCES: down");
  });
});
