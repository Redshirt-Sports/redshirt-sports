import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  class PortalWriteError extends Error {
    constructor(
      readonly code: string,
      message: string,
    ) {
      super(message);
    }
  }
  return {
    PortalWriteError,
    createHighSchool: vi.fn(),
    mergeHighSchoolGroup: vi.fn(),
    resolvePortalActor: vi.fn(async () => "actor_admin"),
    searchHighSchools: vi.fn(),
    updateHighSchool: vi.fn(),
  };
});
const { mockRevalidatePath } = vi.hoisted(() => ({
  mockRevalidatePath: vi.fn(),
}));

vi.mock("@redshirt-sports/db/queries", () => db);
vi.mock("@redshirt-sports/auth/server", () => ({
  auth: vi.fn().mockResolvedValue({ userId: "user_admin" }),
}));
vi.mock("@/lib/access", () => ({ requireArea: vi.fn(async () => ({})) }));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

import {
  createHighSchoolAction,
  findHighSchools,
  mergeHighSchoolsAction,
  saveHighSchool,
} from "@/features/high-schools/high-schools-actions";
import { requireArea } from "@/lib/access";

const school = {
  id: 4,
  name: "Benedictine College Prep",
  city: "Richmond",
  state: "VA",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("high school actions", () => {
  it("checks the desk on every call", async () => {
    db.searchHighSchools.mockResolvedValue([]);
    await findHighSchools("z".repeat(200));
    expect(db.searchHighSchools).toHaveBeenCalledWith("z".repeat(80));
    expect(requireArea).toHaveBeenCalledWith("portal", "recruiting");
  });

  it("adds a school and refuses a blank name", async () => {
    db.createHighSchool.mockResolvedValue(school);
    expect(
      await createHighSchoolAction({
        name: " Benedictine College Prep ",
        city: "Richmond",
        state: "VA",
      }),
    ).toMatchObject({ ok: true, school });
    expect(db.createHighSchool).toHaveBeenCalledWith({
      name: "Benedictine College Prep",
      city: "Richmond",
      state: "VA",
    });
    expect(await createHighSchoolAction({ name: "  " })).toMatchObject({
      ok: false,
    });
    expect(db.createHighSchool).toHaveBeenCalledTimes(1);
  });

  it("says how many players a save touched", async () => {
    db.updateHighSchool.mockResolvedValue({ ...school, players: 2 });
    expect(
      await saveHighSchool({
        id: "4",
        school: { name: "Benedictine", city: "", state: "VA" },
      }),
    ).toMatchObject({
      ok: true,
      message: expect.stringContaining("2 players"),
      school,
    });
    expect(db.updateHighSchool).toHaveBeenCalledWith({
      id: 4,
      name: "Benedictine",
      city: null,
      state: "VA",
      actorUserId: "actor_admin",
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/recruiting", "layout");
  });

  it("merges a group and reports a refused merge", async () => {
    db.mergeHighSchoolGroup.mockResolvedValue({
      id: 4,
      name: "Benedictine",
      moved: 3,
      removed: 2,
    });
    expect(
      await mergeHighSchoolsAction({ intoId: 4, fromIds: [5, "6"] }),
    ).toEqual({
      ok: true,
      message: "Merged 2 schools into Benedictine. 3 players moved.",
    });
    expect(db.mergeHighSchoolGroup).toHaveBeenCalledWith({
      intoId: 4,
      fromIds: [5, 6],
      actorUserId: "actor_admin",
    });
    expect(
      await mergeHighSchoolsAction({ intoId: 4, fromIds: [] }),
    ).toMatchObject({ ok: false });
    db.mergeHighSchoolGroup.mockRejectedValue(
      new db.PortalWriteError(
        "high_school_merge_same",
        "Pick a different school to keep.",
      ),
    );
    expect(await mergeHighSchoolsAction({ intoId: 4, fromIds: [4] })).toEqual({
      ok: false,
      message: "Pick a different school to keep.",
    });
  });
});

describe("parseHighSchoolFilters", async () => {
  const { parseHighSchoolFilters } = await import(
    "@/features/high-schools/high-schools-filters"
  );

  it("reads the URL and drops what it doesn't know", () => {
    expect(
      parseHighSchoolFilters({
        q: "  mater ",
        state: "ca",
        players: "with",
        sort: "players",
        page: "3",
      }),
    ).toEqual({
      query: "mater",
      state: "CA",
      players: "with",
      sort: "players",
      page: 3,
    });
    expect(
      parseHighSchoolFilters({
        state: "California",
        players: "lots",
        sort: "x",
        page: "-2",
      }),
    ).toEqual({
      query: "",
      state: null,
      players: null,
      sort: "name",
      page: 1,
    });
    expect(parseHighSchoolFilters({ state: "none" }).state).toBe("none");
  });
});
