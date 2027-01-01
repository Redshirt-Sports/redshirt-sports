import { eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { readHighSchoolDetails } from "../src/high-schools";
import {
  addDirectorySchools,
  createHighSchool,
  fillHighSchoolDetails,
  listAllHighSchools,
  listHighSchoolDuplicates,
  listHighSchoolStates,
  listHighSchools,
  listHighSchoolsPage,
  mergeHighSchoolGroup,
  mergeHighSchools,
  searchHighSchools,
  updateHighSchool,
} from "../src/queries/high-schools";
import {
  countPortalPlayers,
  createPortalPlayer,
  listPortalPlayers,
  updatePlayerBio,
} from "../src/queries/portal-admin";
import { pushPortal } from "../src/queries/portal-publish";
import {
  highSchoolsTable,
  playerAuditLogTable,
  playersTable,
  publishedPlayersTable,
} from "../src/schema";
import { db, resetDatabase } from "./fixtures";

beforeEach(resetDatabase);

async function player(id: number) {
  const [row] = await db
    .select({
      highSchoolId: playersTable.highSchoolId,
      highSchoolName: playersTable.highSchoolName,
      pendingSince: playersTable.pendingSince,
    })
    .from(playersTable)
    .where(eq(playersTable.id, id));
  return row!;
}

const schools = () =>
  db
    .select({ id: highSchoolsTable.id, name: highSchoolsTable.name })
    .from(highSchoolsTable)
    .orderBy(highSchoolsTable.id);

describe("high schools", () => {
  it("links a typed name to the school already on the list", async () => {
    const a = await createPortalPlayer({
      firstName: "A",
      lastName: "One",
      hometownState: "VA",
      highSchoolName: " Benedictine  College Prep ",
    });
    const b = await createPortalPlayer({
      firstName: "B",
      lastName: "Two",
      hometownState: "va",
      highSchoolName: "benedictine college prep",
    });
    const [only] = await schools();
    expect(await schools()).toHaveLength(1);
    expect(only).toMatchObject({ name: "Benedictine College Prep" });
    expect(await player(a.id)).toMatchObject({
      highSchoolId: only!.id,
      highSchoolName: "Benedictine College Prep",
    });
    expect(await player(b.id)).toMatchObject({
      highSchoolId: only!.id,
      highSchoolName: "Benedictine College Prep",
    });
  });

  it("prefers the school in the player's state when two share a name", async () => {
    await createHighSchool({ name: "Central", city: "Omaha", state: "NE" });
    const texas = await createHighSchool({ name: "Central", state: "TX" });
    const { id } = await createPortalPlayer({
      firstName: "A",
      lastName: "One",
      hometownState: "TX",
      highSchoolName: "Central",
    });
    expect((await player(id)).highSchoolId).toBe(texas.id);
  });

  it("links the only school by a name to a player from another state", async () => {
    const img = await createHighSchool({
      name: "IMG Academy",
      city: "Bradenton",
      state: "FL",
    });
    const { id } = await createPortalPlayer({
      firstName: "A",
      lastName: "One",
      hometownState: "TX",
      highSchoolName: "IMG Academy",
    });
    expect((await player(id)).highSchoolId).toBe(img.id);
  });

  it("never guesses between schools that share a name", async () => {
    const taken = [];
    for (const [city, state] of [
      ["Greer", "SC"],
      ["Dayton", "OH"],
      ["Painesville", "OH"],
    ] as const) {
      taken.push(
        (await createHighSchool({ name: "Riverside", city, state })).id,
      );
    }
    const add = async (lastName: string, city?: string, state?: string) => {
      const { id } = await createPortalPlayer({
        firstName: "A",
        lastName,
        hometownCity: city,
        hometownState: state,
        highSchoolName: "Riverside",
      });
      return (await player(id)).highSchoolId;
    };
    // The town settles it, and so does the only one in the state.
    expect(await add("Town", "Painesville", "OH")).toBe(taken[2]);
    expect(await add("State", "Taylors", "SC")).toBe(taken[0]);
    // Another state, two in the state, or no home: a new school to review.
    const texas = await add("Texas", "Dallas", "TX");
    const ohio = await add("Ohio", "Akron", "OH");
    const nowhere = await add("Nowhere");
    expect(new Set([...taken, texas, ohio, nowhere]).size).toBe(6);
    // Typed again, each finds the one it made.
    expect(await add("Again", "Akron", "OH")).toBe(ohio);
    expect(await add("Still")).toBe(nowhere);
  });

  it("links a typed name however the list writes it", async () => {
    const link = async (
      highSchoolName: string,
      hometownCity: string,
      hometownState: string,
    ) => {
      const { id } = await createPortalPlayer({
        firstName: highSchoolName,
        lastName: hometownCity,
        hometownCity,
        hometownState,
        highSchoolName,
      });
      return player(id);
    };
    // The same name in another state, written exactly as typed, doesn't win.
    await createHighSchool({
      name: "Allen High School",
      city: "Allen",
      state: "KS",
    });
    const allen = await createHighSchool({
      name: "Allen",
      city: "Allen",
      state: "TX",
    });
    const mary = await createHighSchool({
      name: "St. Mary's",
      city: "Orchard Lake",
      state: "MI",
    });
    for (const typed of ["Allen High School", "allen hs", "Allen"]) {
      expect(await link(typed, "Allen", "TX")).toMatchObject({
        highSchoolId: allen.id,
        highSchoolName: "Allen",
      });
    }
    expect(
      (await link("Saint Mary's High School", "Detroit", "MI")).highSchoolId,
    ).toBe(mary.id);
    expect(await schools()).toHaveLength(3);

    // Two it could be in the state, written differently: added, not guessed.
    await createHighSchool({
      name: "Allen High School",
      city: "Houston",
      state: "TX",
    });
    const unsure = await link("Allen HS", "Dallas", "TX");
    expect(unsure.highSchoolName).toBe("Allen HS");
    expect(await schools()).toHaveLength(5);
    // "School" is part of the name: a different school.
    await link("Allen School", "Allen", "TX");
    expect(await schools()).toHaveLength(6);
  });

  it("links a picked school by id, copying its name, and clears it", async () => {
    const school = await createHighSchool({
      name: "Bishop Gorman",
      state: "NV",
    });
    const { id } = await createPortalPlayer({
      firstName: "A",
      lastName: "One",
    });
    await updatePlayerBio({
      playerId: id,
      firstName: "A",
      lastName: "One",
      highSchoolId: school.id,
      highSchoolName: "ignored when an id is given",
    });
    expect(await player(id)).toMatchObject({
      highSchoolId: school.id,
      highSchoolName: "Bishop Gorman",
    });
    await updatePlayerBio({ playerId: id, firstName: "A", lastName: "One" });
    expect(await player(id)).toMatchObject({
      highSchoolId: null,
      highSchoolName: null,
    });
    await expect(
      updatePlayerBio({
        playerId: id,
        firstName: "A",
        lastName: "One",
        highSchoolId: 99_999,
      }),
    ).rejects.toMatchObject({ code: "high_school_not_found" });
  });

  it("refuses a second school with the same name and place", async () => {
    await createHighSchool({
      name: "Mater Dei",
      city: "Santa Ana",
      state: "CA",
    });
    await expect(
      createHighSchool({ name: "mater dei", city: "santa ana", state: "ca" }),
    ).rejects.toMatchObject({ code: "high_school_exists" });
  });

  it("renames a school on every player and queues them for the push", async () => {
    const { id } = await createPortalPlayer({
      firstName: "A",
      lastName: "One",
      highSchoolName: "Benedictine",
    });
    await pushPortal({ trigger: "admin" });
    const [school] = await schools();
    const saved = await updateHighSchool({
      id: school!.id,
      name: "Benedictine College Prep",
      city: "Richmond",
      state: "va",
    });
    expect(saved).toMatchObject({ state: "VA", players: 1 });
    expect(await player(id)).toMatchObject({
      highSchoolName: "Benedictine College Prep",
      pendingSince: expect.any(Date),
    });
    expect(
      await db
        .select({ after: playerAuditLogTable.after })
        .from(playerAuditLogTable)
        .where(isNull(playerAuditLogTable.pushId)),
    ).toEqual([{ after: { highSchoolName: "Benedictine College Prep" } }]);

    // Saving it unchanged leaves players alone.
    await pushPortal({ trigger: "admin" });
    await updateHighSchool({
      id: school!.id,
      name: "Benedictine College Prep",
      city: "Richmond",
      state: "VA",
    });
    expect((await player(id)).pendingSince).toBeNull();

    // Moving it queues them: the push carries the school's town.
    await updateHighSchool({
      id: school!.id,
      name: "Benedictine College Prep",
      city: "Goochland",
      state: "VA",
    });
    expect((await player(id)).pendingSince).toEqual(expect.any(Date));
    await pushPortal({ trigger: "admin" });
    const [published] = await db
      .select({ doc: publishedPlayersTable.doc })
      .from(publishedPlayersTable)
      .where(eq(publishedPlayersTable.playerId, id));
    expect(published?.doc).toMatchObject({
      highSchoolCity: "Goochland",
      highSchoolState: "VA",
    });
  });

  it("merges a duplicate into the school to keep", async () => {
    const keep = await createHighSchool({
      name: "Benedictine College Prep",
      state: "VA",
    });
    const dupe = await createHighSchool({
      name: "Benedictine Prep",
      state: "VA",
    });
    const { id } = await createPortalPlayer({
      firstName: "A",
      lastName: "One",
      highSchoolId: dupe.id,
    });
    expect((await listHighSchools()).map((s) => [s.name, s.players])).toEqual([
      ["Benedictine College Prep", 0],
      ["Benedictine Prep", 1],
    ]);
    expect(
      await mergeHighSchools({ fromId: dupe.id, intoId: keep.id }),
    ).toMatchObject({ moved: 1 });
    expect(await player(id)).toMatchObject({
      highSchoolId: keep.id,
      highSchoolName: "Benedictine College Prep",
    });
    expect((await schools()).map((s) => s.id)).toEqual([keep.id]);
    await expect(
      mergeHighSchools({ fromId: keep.id, intoId: keep.id }),
    ).rejects.toMatchObject({ code: "high_school_merge_same" });
    await expect(
      mergeHighSchools({ fromId: dupe.id, intoId: keep.id }),
    ).rejects.toMatchObject({ code: "high_school_not_found" });
  });

  it("searches by name or city once two characters are typed", async () => {
    await createHighSchool({
      name: "Mater Dei",
      city: "Santa Ana",
      state: "CA",
    });
    await createHighSchool({
      name: "St. John Bosco",
      city: "Bellflower",
      state: "CA",
    });
    expect((await searchHighSchools("m")).length).toBe(0);
    expect((await searchHighSchools("dei")).map((s) => s.name)).toEqual([
      "Mater Dei",
    ]);
    expect((await searchHighSchools("bell")).map((s) => s.name)).toEqual([
      "St. John Bosco",
    ]);
    expect(await searchHighSchools("%%")).toEqual([]);
  });

  it("narrows a search by state, and puts schools with players first", async () => {
    await createHighSchool({ name: "Central", city: "Omaha", state: "NE" });
    await createHighSchool({ name: "Central", city: "Keller", state: "TX" });
    const played = await createHighSchool({
      name: "Central Catholic",
      city: "San Antonio",
      state: "TX",
    });
    await createHighSchool({ name: "Mount Lawn", city: "Reno", state: "NV" });
    await createPortalPlayer({
      firstName: "A",
      lastName: "One",
      highSchoolId: played.id,
    });
    const found = async (query: string) =>
      (await searchHighSchools(query)).map((s) => `${s.name}, ${s.state}`);
    expect((await found("central"))[0]).toBe("Central Catholic, TX");
    expect(await found("central tx")).toEqual([
      "Central Catholic, TX",
      "Central, TX",
    ]);
    expect(await found("Central, NE")).toEqual(["Central, NE"]);
    // "La" is a state, and also the start of a word.
    expect(await found("Mount La")).toEqual(["Mount Lawn, NV"]);
  });

  it("finds a school however its name is written", async () => {
    await createHighSchool({ name: "Allen", city: "Allen", state: "TX" });
    await createHighSchool({
      name: "Allen High School",
      city: "Allen",
      state: "NE",
    });
    const played = await createHighSchool({
      name: "Allen Park",
      city: "Allen Park",
      state: "MI",
    });
    await createPortalPlayer({
      firstName: "A",
      lastName: "One",
      highSchoolId: played.id,
    });
    await createHighSchool({ name: "St. Jude", city: "Mobile", state: "AL" });
    await createHighSchool({ name: "Saint Jude", city: "Erie", state: "PA" });
    const found = async (query: string) =>
      (await searchHighSchools(query)).map((s) => `${s.name}, ${s.state}`);
    for (const query of ["Allen High School", "allen  hs", "Allen High Sch"]) {
      expect(await found(query)).toEqual([
        "Allen, TX",
        "Allen High School, NE",
        "Allen Park, MI",
      ]);
    }
    for (const query of ["Allen High School TX", "allen,tx", "Allen , TX"]) {
      expect(await found(query)).toEqual(["Allen, TX"]);
    }
    for (const query of ["st jude", "St. Jude", "saint jude hs"]) {
      expect((await found(query)).sort()).toEqual([
        "Saint Jude, PA",
        "St. Jude, AL",
      ]);
    }
    expect((await listHighSchoolsPage({ query: "Allen HS" })).total).toBe(3);
  });

  it("adds imported schools once and leaves listed ones alone", async () => {
    const listed = await createHighSchool({
      name: "Allen High School",
      city: "Allen",
      state: "TX",
    });
    const directory = [
      { name: "Allen High School", city: "Allen", state: "TX" },
      { name: "Plano Senior High School", city: "Plano", state: "TX" },
    ];
    expect(await addDirectorySchools(directory)).toBe(1);
    expect(await addDirectorySchools(directory)).toBe(0);
    expect(await addDirectorySchools([])).toBe(0);
    const all = await listAllHighSchools();
    expect(all).toHaveLength(2);
    expect(all[0]).toEqual(listed);
  });

  it("stores details, filling only blanks on a listed school", async () => {
    const details = (row: Record<string, string>) =>
      readHighSchoolDetails((column) => row[column] ?? "");
    const stored = async (id: number) => {
      const [row] = await db
        .select({
          mascot: highSchoolsTable.mascot,
          website: highSchoolsTable.website,
          socials: highSchoolsTable.socials,
          color: highSchoolsTable.primaryColor,
        })
        .from(highSchoolsTable)
        .where(eq(highSchoolsTable.id, id));
      return row!;
    };
    await addDirectorySchools([
      {
        name: "Allen",
        city: "Allen",
        state: "TX",
        details: details({
          mascot: "Eagles",
        }),
      },
    ]);
    const [allen] = await schools();
    expect(await stored(allen!.id)).toMatchObject({
      mascot: "Eagles",
      website: null,
    });

    const more = details({
      mascot: "Hawks",
      website: "https://allen.example.org",
      socials: '{"footballTwitter":"AllenFB"}',
    });
    expect(await fillHighSchoolDetails([])).toBe(0);
    expect(
      await fillHighSchoolDetails([{ id: allen!.id, details: more }]),
    ).toBe(1);
    expect(await stored(allen!.id)).toEqual({
      mascot: "Eagles",
      website: "https://allen.example.org/",
      socials: { footballTwitter: "https://x.com/AllenFB" },
      color: null,
    });
    // Nothing left to fill.
    expect(
      await fillHighSchoolDetails([{ id: allen!.id, details: more }]),
    ).toBe(0);

    // A merge keeps what the duplicate knew.
    const keep = await createHighSchool({ name: "Allen HS", state: "TX" });
    await mergeHighSchools({ fromId: allen!.id, intoId: keep.id });
    expect(await stored(keep.id)).toMatchObject({
      mascot: "Eagles",
      socials: { footballTwitter: "https://x.com/AllenFB" },
    });
  });

  it("lets one of two opposite merges win without a deadlock", async () => {
    for (let round = 0; round < 5; round++) {
      const a = await createHighSchool({ name: `Opposite ${round} A` });
      const b = await createHighSchool({ name: `Opposite ${round} B` });
      const results = await Promise.allSettled([
        mergeHighSchools({ fromId: a.id, intoId: b.id }),
        mergeHighSchools({ fromId: b.id, intoId: a.id }),
      ]);
      const lost = results.filter((result) => result.status === "rejected");
      expect(lost).toHaveLength(1);
      expect(lost[0]!.reason).toMatchObject({ code: "high_school_not_found" });
    }
  });

  it("pages, filters and sorts the list", async () => {
    const mater = await createHighSchool({
      name: "Mater Dei",
      city: "Santa Ana",
      state: "CA",
    });
    await createHighSchool({ name: "Bosco", city: "Bellflower", state: "CA" });
    await createHighSchool({ name: "Allen", state: "TX" });
    await createHighSchool({ name: "No State Prep" });
    for (const lastName of ["One", "Two"]) {
      await createPortalPlayer({
        firstName: "A",
        lastName,
        highSchoolId: mater.id,
      });
    }

    const first = await listHighSchoolsPage({ pageSize: 2 });
    expect(first.total).toBe(4);
    expect(first.schools.map((s) => s.name)).toEqual(["Allen", "Bosco"]);
    const second = await listHighSchoolsPage({ pageSize: 2, page: 2 });
    expect(second.schools.map((s) => [s.name, s.players])).toEqual([
      ["Mater Dei", 2],
      ["No State Prep", 0],
    ]);

    expect(
      (await listHighSchoolsPage({ state: "ca" })).schools.map((s) => s.name),
    ).toEqual(["Bosco", "Mater Dei"]);
    expect(
      (await listHighSchoolsPage({ state: "none" })).schools.map((s) => s.name),
    ).toEqual(["No State Prep"]);
    const withPlayers = await listHighSchoolsPage({ players: "with" });
    expect(withPlayers).toMatchObject({ total: 1 });
    expect((await listHighSchoolsPage({ players: "without" })).total).toBe(3);
    expect(
      (await listHighSchoolsPage({ sort: "players" })).schools[0]?.name,
    ).toBe("Mater Dei");
    expect(
      (await listHighSchoolsPage({ query: "bell" })).schools.map((s) => s.name),
    ).toEqual(["Bosco"]);
    expect(await listHighSchoolStates()).toEqual([
      { state: "CA", schools: 2 },
      { state: "TX", schools: 1 },
      { state: null, schools: 1 },
    ]);
  });

  it("lists a school's players on either desk", async () => {
    const school = await createHighSchool({ name: "Allen", state: "TX" });
    const other = await createHighSchool({ name: "Plano", state: "TX" });
    const ids = [];
    for (const lastName of ["Ay", "Bee"]) {
      const created = await createPortalPlayer({
        firstName: "P",
        lastName,
        highSchoolId: school.id,
      });
      ids.push(created.id);
    }
    await createPortalPlayer({
      firstName: "P",
      lastName: "Cee",
      highSchoolId: other.id,
    });
    // Neither has a high school recruitment, so the recruiting desk alone
    // wouldn't list them; the school's count covers both desks.
    expect(await countPortalPlayers({ kind: "high_school" })).toBe(0);
    const filters = { kind: "high_school" as const, highSchoolId: school.id };
    expect(await countPortalPlayers(filters)).toBe(2);
    const listed = await listPortalPlayers(filters);
    expect(listed.map((p) => p.id).sort()).toEqual(ids.sort());
  });

  it("finds schools entered twice", async () => {
    const a = await createHighSchool({
      name: "St. Thomas Aquinas High School",
      city: "Fort Lauderdale",
      state: "FL",
    });
    const b = await createHighSchool({
      name: "Saint Thomas Aquinas",
      state: "FL",
    });
    const c = await createHighSchool({
      name: "St Thomas Aquinas HS",
      city: "Fort Lauderdale",
      state: "fl",
    });
    // The same name in another city is another school.
    await createHighSchool({
      name: "St. Thomas Aquinas",
      city: "Overland Park",
      state: "KS",
    });
    await createHighSchool({
      name: "Benedictine College Prep",
      city: "Richmond",
      state: "VA",
    });
    const typo = await createHighSchool({
      name: "Benedictine Colege Prep",
      state: "VA",
    });
    // A name with another real word in it is another school.
    await createHighSchool({ name: "McKinney", city: "McKinney", state: "TX" });
    await createHighSchool({
      name: "McKinney Boyd",
      city: "McKinney",
      state: "TX",
    });
    await createPortalPlayer({
      firstName: "A",
      lastName: "One",
      highSchoolId: c.id,
    });

    const groups = await listHighSchoolDuplicates();
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ match: "same" });
    // The school with players comes first: the likeliest to keep.
    expect(groups[0]!.schools.map((s) => s.id)).toEqual([c.id, b.id, a.id]);
    expect(groups[1]).toMatchObject({ match: "similar" });
    expect(groups[1]!.schools.map((s) => s.id)).toContain(typo.id);
  });

  it("merges a whole group at once", async () => {
    const keep = await createHighSchool({ name: "Allen", state: "TX" });
    const one = await createHighSchool({ name: "Allen HS", state: "TX" });
    const two = await createHighSchool({
      name: "Allen High School",
      state: "TX",
    });
    const players = [];
    for (const [lastName, highSchoolId] of [
      ["One", one.id],
      ["Two", two.id],
    ] as const) {
      players.push(
        await createPortalPlayer({ firstName: "A", lastName, highSchoolId }),
      );
    }
    expect(
      await mergeHighSchoolGroup({
        fromIds: [one.id, two.id],
        intoId: keep.id,
      }),
    ).toMatchObject({ moved: 2, removed: 2 });
    for (const { id } of players) {
      expect(await player(id)).toMatchObject({
        highSchoolId: keep.id,
        highSchoolName: "Allen",
      });
    }
    expect((await schools()).map((s) => s.id)).toEqual([keep.id]);
    await expect(
      mergeHighSchoolGroup({ fromIds: [keep.id], intoId: keep.id }),
    ).rejects.toMatchObject({ code: "high_school_merge_same" });
  });
});
