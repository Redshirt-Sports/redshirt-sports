import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { createHighSchool } from "../src/queries/high-schools";
import {
  listDuplicateCandidates,
  mergePlayers,
} from "../src/queries/player-duplicates";
import {
  createPortalPlayer,
  getPortalPlayer,
  listPortalPlayers,
} from "../src/queries/portal-admin";
import { pushPortal } from "../src/queries/portal-publish";
import {
  playersTable,
  publishedPlayersTable,
  publishedWireEventsTable,
  sportsTable,
} from "../src/schema";
import { db, resetDatabase } from "./fixtures";

// Every read takes the linked school's name, and uses the name on the player
// only when there's no link. Writes keep the two the same, so these tests set
// the player's columns directly to tell them apart.

let footballId: string;

beforeEach(async () => {
  await resetDatabase();
  footballId = randomUUID();
  await db
    .insert(sportsTable)
    .values({ id: footballId, slug: "football", name: "Football" });
});

/** A transfer whose high school columns are exactly these. */
async function playerWith(
  highSchool: { highSchoolId: number | null; highSchoolName: string | null },
  { firstName = "Kai", lastName = "Morgan", college = "Carroll College" } = {},
) {
  const { id } = await createPortalPlayer({
    firstName,
    lastName,
    entry: {
      sportId: footballId,
      cycleYear: 2026,
      origin: { schoolName: college },
      enteredAt: new Date(Date.UTC(2026, 0, 2)),
    },
  });
  await db.update(playersTable).set(highSchool).where(eq(playersTable.id, id));
  return id;
}

const gorman = () =>
  createHighSchool({ name: "Bishop Gorman", city: "Las Vegas", state: "NV" });

async function published(id: number) {
  await pushPortal({ trigger: "admin" });
  const [page] = await db
    .select({ doc: publishedPlayersTable.doc })
    .from(publishedPlayersTable)
    .where(eq(publishedPlayersTable.playerId, id));
  const [wire] = await db
    .select({ row: publishedWireEventsTable.row })
    .from(publishedWireEventsTable)
    .where(eq(publishedWireEventsTable.playerId, id));
  return [page!.doc, wire!.row] as Record<string, unknown>[];
}

describe("a linked player", () => {
  it("is published with the school's name and town, not the copied name", async () => {
    const school = await gorman();
    const id = await playerWith({
      highSchoolId: school.id,
      highSchoolName: "Out of date",
    });
    for (const doc of await published(id)) {
      expect(doc).toMatchObject({
        highSchoolName: "Bishop Gorman",
        highSchoolCity: "Las Vegas",
        highSchoolState: "NV",
      });
    }
  });

  it("shows the school's name on the desk list and the player page", async () => {
    const school = await gorman();
    const id = await playerWith({
      highSchoolId: school.id,
      highSchoolName: null,
    });
    expect(await listPortalPlayers()).toEqual([
      expect.objectContaining({ id, highSchoolName: "Bishop Gorman" }),
    ]);
    expect(await getPortalPlayer(id)).toMatchObject({
      highSchoolId: school.id,
      highSchoolName: "Bishop Gorman",
    });
  });
});

describe("a player with only a typed name", () => {
  const typed = { highSchoolId: null, highSchoolName: "Sentinel" };

  it("is published with that name and no town", async () => {
    for (const doc of await published(await playerWith(typed))) {
      expect(doc).toMatchObject({ highSchoolName: "Sentinel" });
      expect(doc).not.toHaveProperty("highSchoolCity");
      expect(doc).not.toHaveProperty("highSchoolState");
    }
  });

  it("shows that name on the desk list and the player page", async () => {
    const id = await playerWith(typed);
    expect(await listPortalPlayers()).toEqual([
      expect.objectContaining({ id, highSchoolName: "Sentinel" }),
    ]);
    expect(await getPortalPlayer(id)).toMatchObject(typed);
  });
});

it("has no high school name when a player has neither", async () => {
  const id = await playerWith({ highSchoolId: null, highSchoolName: null });
  expect(await getPortalPlayer(id)).toMatchObject({ highSchoolName: null });
  for (const doc of await published(id)) {
    expect(doc).not.toHaveProperty("highSchoolName");
  }
});

describe("duplicate players", () => {
  it("compares a linked school's name with a typed one", async () => {
    const school = await gorman();
    await playerWith({
      highSchoolId: school.id,
      highSchoolName: "Out of date",
    });
    await playerWith(
      { highSchoolId: null, highSchoolName: "Bishop Gorman HS" },
      { college: "Rocky Mountain" },
    );
    expect(await listDuplicateCandidates()).toEqual([
      expect.objectContaining({ sameHighSchool: true, sameSchool: false }),
    ]);
  });

  it("compares two typed names", async () => {
    await playerWith({ highSchoolId: null, highSchoolName: "Sentinel" });
    await playerWith(
      { highSchoolId: null, highSchoolName: "Sentinel HS" },
      { college: "Rocky Mountain" },
    );
    expect(await listDuplicateCandidates()).toEqual([
      expect.objectContaining({ sameHighSchool: true }),
    ]);
  });

  it("keeps the survivor's linked school in a merge, even with no copied name", async () => {
    const school = await gorman();
    const other = await createHighSchool({ name: "Sentinel", state: "MT" });
    const survivorId = await playerWith({
      highSchoolId: school.id,
      highSchoolName: null,
    });
    const loserId = await playerWith({
      highSchoolId: other.id,
      highSchoolName: "Sentinel",
    });
    await mergePlayers({ survivorId, loserId });
    expect(await getPortalPlayer(survivorId)).toMatchObject({
      highSchoolId: school.id,
      highSchoolName: "Bishop Gorman",
    });
  });

  it("takes the merged player's school when the survivor has none", async () => {
    const school = await gorman();
    const survivorId = await playerWith({
      highSchoolId: null,
      highSchoolName: null,
    });
    const loserId = await playerWith({
      highSchoolId: school.id,
      highSchoolName: "Bishop Gorman",
    });
    await mergePlayers({ survivorId, loserId });
    expect(await getPortalPlayer(survivorId)).toMatchObject({
      highSchoolId: school.id,
      highSchoolName: "Bishop Gorman",
    });
  });
});
