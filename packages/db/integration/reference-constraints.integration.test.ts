import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { upsertSchoolFromSanity } from "../src/queries/schools";
import {
  ballotEntriesTable,
  ballotsTable,
  conferencesTable,
  schoolConferenceAffiliationsTable,
  schoolsTable,
} from "../src/schema";
import {
  ballotEntries,
  createPollWeekFixture,
  createVoter,
  db,
  type PollWeekFixture,
  resetDatabase,
} from "./fixtures";

let fixture: PollWeekFixture;

beforeEach(async () => {
  await resetDatabase();
  fixture = await createPollWeekFixture();
});

/** The name of the constraint a write broke. */
async function brokenConstraint(write: Promise<unknown>) {
  try {
    await write;
  } catch (error) {
    const { cause } = error as { cause?: { constraint_name?: string } };
    return cause?.constraint_name;
  }
  return undefined;
}

describe("conference affiliations", () => {
  it("can't name a school or conference that doesn't exist", async () => {
    const [conference] = await db
      .insert(conferencesTable)
      .values({ name: "Big Sky" })
      .returning();

    expect(
      await brokenConstraint(
        db.insert(schoolConferenceAffiliationsTable).values({
          schoolId: "missing",
          sportId: fixture.sportId,
          conferenceId: conference!.id,
        }),
      ),
    ).toBe("school_conference_affiliations_school_id_schools_id_fk");
    expect(
      await brokenConstraint(
        db.insert(schoolConferenceAffiliationsTable).values({
          schoolId: fixture.schoolIds[0]!,
          sportId: fixture.sportId,
          conferenceId: "missing",
        }),
      ),
    ).toBe("school_conference_affiliations_conference_id_conferences_id_fk");
  });
});

describe("ballot entries", () => {
  it("take only ranks 1 to 25, worth 26 minus the rank", async () => {
    const voter = await createVoter(fixture);
    const [ballot] = await db
      .insert(ballotsTable)
      .values({
        id: randomUUID(),
        pollId: fixture.pollId,
        userId: voter.id,
        weekId: fixture.weekIds[0]!,
      })
      .returning();
    const entry = { ballotId: ballot!.id, schoolId: fixture.schoolIds[0]! };

    expect(
      await brokenConstraint(
        db.insert(ballotEntriesTable).values({ ...entry, rank: 26, points: 0 }),
      ),
    ).toBe("ballot_entries_rank_check");
    expect(
      await brokenConstraint(
        db.insert(ballotEntriesTable).values({ ...entry, rank: 1, points: 24 }),
      ),
    ).toBe("ballot_entries_points_check");
    await db
      .insert(ballotEntriesTable)
      .values(
        ballotEntries(fixture).map((row) => ({ ...row, ballotId: ballot!.id })),
      );
  });
});

describe("upsertSchoolFromSanity", () => {
  it("writes only when something changed", async () => {
    const payload = {
      sanityId: "sanity-montana",
      name: "Montana",
      slug: "montana",
      image: { asset: { _ref: "image-1" } },
    };
    const inserted = await upsertSchoolFromSanity(payload);
    expect(inserted.action).toBe("inserted");
    const read = () =>
      db.select().from(schoolsTable).where(eq(schoolsTable.id, inserted.id));
    const before = await read();

    expect(await upsertSchoolFromSanity(payload)).toEqual({
      action: "unchanged",
      id: inserted.id,
    });
    expect(await read()).toEqual(before);

    expect(
      await upsertSchoolFromSanity({ ...payload, name: "Montana Grizzlies" }),
    ).toEqual({ action: "updated", id: inserted.id });
  });
});
