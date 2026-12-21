import { describe, expect, it } from "vitest";

import {
  parseBowlProjections,
  projectionChoices,
} from "@/utils/bowl-projections";

const ID = "00000000-0000-4000-8000-000000000015";
const OTHER = "00000000-0000-4000-8000-000000000014";
const week15 = { id: ID, label: "2026 · Week 15 projection · Jane Doe" };

describe("parseBowlProjections", () => {
  it("keeps well-formed projections only", () => {
    expect(
      parseBowlProjections({
        projections: [
          week15,
          { id: "not-a-uuid", label: "Bad" },
          { id: OTHER },
          null,
        ],
      }),
    ).toEqual([week15]);
  });

  it("is empty for anything else", () => {
    expect(parseBowlProjections(null)).toEqual([]);
    expect(parseBowlProjections({ projections: "nope" })).toEqual([]);
    expect(parseBowlProjections("html")).toEqual([]);
  });
});

describe("projectionChoices", () => {
  it("lists published projections as they are", () => {
    expect(projectionChoices([week15], {})).toEqual([week15]);
    expect(projectionChoices([week15], { id: ID })).toEqual([week15]);
  });

  it("keeps a stored projection the site no longer lists, by its last name", () => {
    expect(
      projectionChoices([week15], {
        id: OTHER,
        label: "2026 · Week 14 projection",
      }),
    ).toEqual([
      { id: OTHER, label: "2026 · Week 14 projection (not published)" },
      week15,
    ]);
    expect(projectionChoices([], { id: OTHER })[0]?.label).toBe(
      `${OTHER} (not published)`,
    );
  });
});
