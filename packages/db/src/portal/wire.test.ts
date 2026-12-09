import { describe, expect, it } from "vitest";

import type { PublishedWireRow } from "./published";
import { currentCycleYear, wireReferences, wireSchoolKey } from "./wire";

const row = (
  eventId: number,
  schoolId: string,
  origin: string,
): PublishedWireRow => ({
  v: 1,
  eventId,
  type: "committed",
  occurredAt: "2026-01-05T00:00:00.000Z",
  superseded: false,
  playerId: 100000 + eventId,
  slug: "a-b",
  firstName: "A",
  lastName: "B",
  isGradTransfer: false,
  recruitmentId: eventId,
  status: "committed",
  schoolId,
  origin: {
    schoolId: origin,
    divisionId: "d1",
    subdivisionId: "fcs",
    conferenceId: "big-sky",
  },
  destination: { schoolId, divisionId: "d1", conferenceId: "mw" },
});

describe("currentCycleYear", () => {
  it("rolls over in July", () => {
    expect(currentCycleYear(new Date(Date.UTC(2026, 5, 30)))).toBe(2026);
    expect(currentCycleYear(new Date(Date.UTC(2026, 6, 1)))).toBe(2027);
    expect(currentCycleYear(new Date(Date.UTC(2026, 11, 15)))).toBe(2027);
  });
});

describe("wireReferences", () => {
  it("names every school, level, and conference the rows point at", () => {
    const refs = wireReferences([
      { ...row(1, "unr", "mont"), path: [{ schoolId: "boise" }] },
      row(2, "unlv", "mont"),
    ]);
    expect([...refs.schools].sort()).toEqual(["boise", "mont", "unlv", "unr"]);
    expect([...refs.levels].sort()).toEqual(["d1", "fcs"]);
    expect([...refs.conferences].sort()).toEqual(["big-sky", "mw"]);
  });
});

describe("wireSchoolKey", () => {
  it("prefers a school's slug, then its id, then its typed name", () => {
    expect(wireSchoolKey({ schoolId: "s1" }, { slug: "montana" })).toBe(
      "montana",
    );
    expect(wireSchoolKey({ schoolId: "s1" }, null)).toBe("s1");
    expect(wireSchoolKey({ schoolName: "Tiny College" }, null)).toBe(
      "name:Tiny College",
    );
    expect(wireSchoolKey({}, null)).toBeNull();
  });
});
