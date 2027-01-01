import { gzipSync } from "node:zlib";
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
    addDirectorySchools: vi.fn(),
    createHighSchool: vi.fn(),
    fillHighSchoolDetails: vi.fn(),
    listAllHighSchools: vi.fn(),
    mergeHighSchoolGroup: vi.fn(),
    resolvePortalActor: vi.fn(async () => "actor_admin"),
    searchHighSchools: vi.fn(),
    updateHighSchool: vi.fn(),
    vacuumHighSchools: vi.fn(),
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
  importHighSchools,
  mergeHighSchoolsAction,
  previewHighSchoolImport,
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

describe("high school CSV import", () => {
  const upload = (csv: string | Uint8Array, zip = true) => {
    const form = new FormData();
    const body = zip ? new Uint8Array(gzipSync(csv)) : String(csv);
    form.set("file", new Blob([body]), "schools.csv.gz");
    return form;
  };
  const CSV = [
    "name,city,state,mascot",
    "Allen,Allen,TX,Eagles",
    "Plano HS,Plano,TX,Wildcats",
    "Central,Dallas,TX,",
    "Hill Middle School,Dallas,TX,",
  ].join("\n");

  beforeEach(() => {
    db.listAllHighSchools.mockResolvedValue([
      { id: 1, name: "Allen High School", city: "Allen", state: "TX" },
      { id: 2, name: "Central", city: "Houston", state: "TX" },
    ]);
    db.addDirectorySchools.mockResolvedValue(1);
    db.fillHighSchoolDetails.mockResolvedValue(1);
    db.vacuumHighSchools.mockResolvedValue(undefined);
  });

  it("previews without saving", async () => {
    expect(await previewHighSchoolImport(upload(CSV))).toMatchObject({
      ok: true,
      added: 1,
      filled: 1,
      matched: 1,
      heldCount: 1,
      held: [
        {
          listed: { id: 2 },
          reason: "other_town",
          candidates: [{ name: "Central", city: "Dallas", state: "TX" }],
          more: 0,
        },
      ],
      skippedCount: 1,
      skipped: [{ reason: "not_a_high_school" }],
    });
    expect(requireArea).toHaveBeenCalledWith("portal", "recruiting");
    expect(db.addDirectorySchools).not.toHaveBeenCalled();
    expect(db.fillHighSchoolDetails).not.toHaveBeenCalled();
  });

  it("imports what the file says, and survives a failed vacuum", async () => {
    db.vacuumHighSchools.mockRejectedValue(new Error("busy"));
    expect(await importHighSchools(upload(CSV))).toEqual({
      ok: true,
      message: "Added 1 school and filled in details on 1.",
    });
    expect(requireArea).toHaveBeenCalledWith("portal", "recruiting");
    expect(db.addDirectorySchools).toHaveBeenCalledWith([
      expect.objectContaining({ name: "Plano High School", city: "Plano" }),
    ]);
    expect(db.fillHighSchoolDetails).toHaveBeenCalledWith([
      { id: 1, details: expect.objectContaining({ mascot: "Eagles" }) },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/portal", "layout");
  });

  it("refuses a file in another encoding, and reads an accented one", async () => {
    const csv = "name,city,state\nPeñitas,Peñitas,TX";
    // How Excel on Windows writes a plain "CSV".
    const old = upload(Buffer.from(csv, "latin1"));
    for (const call of [previewHighSchoolImport, importHighSchools]) {
      expect(await call(old)).toEqual({
        ok: false,
        message: expect.stringContaining("CSV UTF-8"),
      });
    }
    expect(db.addDirectorySchools).not.toHaveBeenCalled();
    // "CSV UTF-8" starts with a byte order mark.
    expect(await importHighSchools(upload(`\uFEFF${csv}`))).toMatchObject({
      ok: true,
    });
    expect(db.addDirectorySchools).toHaveBeenCalledWith([
      expect.objectContaining({ name: "Peñitas", city: "Peñitas" }),
    ]);
  });

  it("refuses a file it can't read", async () => {
    for (const form of [
      new FormData(),
      upload(CSV, false),
      upload("a".repeat(21 * 1024 * 1024)),
      upload("school,town\nAllen,Allen"),
    ]) {
      expect(await importHighSchools(form)).toMatchObject({ ok: false });
    }
    expect(
      await previewHighSchoolImport(upload("name,city\nAllen,Allen")),
    ).toEqual({ ok: false, message: "The list has no state column." });
    expect(db.addDirectorySchools).not.toHaveBeenCalled();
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
