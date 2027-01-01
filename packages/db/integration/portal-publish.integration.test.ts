import { randomUUID } from "node:crypto";
import { asc, eq, isNull, type SQL, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  publishedPlayerDocSchema,
  publishedRedirectDocSchema,
  publishedWireRowSchema,
} from "../src/portal/published";
import { reduceRecruitment } from "../src/portal/reduce-recruitment";
import { createPlayer, PORTAL_PUSH_LOCK_SQL } from "../src/queries/players";
import {
  addPastEnrollment,
  updateEnrollmentStartYear,
  updatePlayerBio,
  updateRecruitmentDetails,
} from "../src/queries/portal-admin";
import {
  importPortalRows,
  updateImportedPortalRow,
} from "../src/queries/portal-import";
import {
  expirePendingPortalPushes,
  getPortalPendingSummary,
  pushPortal,
  setPlayerHidden,
} from "../src/queries/portal-publish";
import {
  dropStagedRecruitment,
  enterStagedRecruitment,
  getRecruitmentEvents,
  openRecruitment,
  recordPastTransfer,
  recordRecruitmentEvent,
  stageEnteredRecruitment,
  voidRecruitmentEvent,
} from "../src/queries/recruitments";
import {
  playerAuditLogTable,
  playerEnrollmentsTable,
  playersTable,
  portalPushesTable,
  publishedPlayersTable,
  publishedWireEventsTable,
  recruitmentsTable,
  schoolsTable,
  sportsTable,
} from "../src/schema";
import {
  db,
  heldAdvisoryLocks,
  resetDatabase,
  settledWithin,
  waitForAdvisoryLockWaiter,
} from "./fixtures";

const day = (n: number, year = 2027) => new Date(Date.UTC(year, 0, n));

let sportId: string;
const school = { montana: "", sacState: "", boiseState: "", idaho: "" };

async function newPlayer(firstName = "Jalen", lastName = "Brooks") {
  return db.transaction((tx) => createPlayer(tx, { firstName, lastName }));
}

async function enter(
  playerId: number,
  overrides: Record<string, unknown> = {},
) {
  return openRecruitment({
    playerId,
    sportId,
    cycleYear: 2027,
    origin: { schoolId: school.montana },
    originStartYear: 2025,
    enteredAt: day(2),
    classAtEntry: "RS-SO",
    attributes: { position: "QB", heightIn: 74, weightLb: 205 },
    sourceType: "social",
    sourceUrl: "https://example.com/private-source",
    sourceNote: "DM from the player's coach",
    ...overrides,
  });
}

const move = (
  recruitmentId: number,
  type: Parameters<typeof recordRecruitmentEvent>[0]["type"],
  at: number,
  schoolId?: string,
) =>
  recordRecruitmentEvent({
    recruitmentId,
    type,
    occurredAt: day(at),
    school: schoolId ? { schoolId } : null,
    sourceNote: "private",
  });

const publishedPlayer = async (playerId: number) => {
  const [row] = await db
    .select()
    .from(publishedPlayersTable)
    .where(eq(publishedPlayersTable.playerId, playerId));
  return row;
};

const wireRows = (playerId: number) =>
  db
    .select()
    .from(publishedWireEventsTable)
    .where(eq(publishedWireEventsTable.playerId, playerId))
    .orderBy(
      asc(publishedWireEventsTable.occurredAt),
      asc(publishedWireEventsTable.eventId),
    );

/** Hold a lock in an open transaction until released, like an in-flight save or push. */
async function holdLock(statement: SQL) {
  let release!: () => void;
  let held!: () => void;
  const acquired = new Promise<void>((resolve) => {
    held = resolve;
  });
  const done = db.transaction(async (tx) => {
    await tx.execute(statement);
    held();
    await new Promise<void>((resolve) => {
      release = resolve;
    });
  });
  await acquired;
  return { release: () => release(), done };
}

beforeEach(async () => {
  await resetDatabase();
  sportId = randomUUID();
  await db
    .insert(sportsTable)
    .values({ id: sportId, slug: "football", name: "Football" });
  const schools = await db
    .insert(schoolsTable)
    .values([
      { name: "Montana", sanityId: "sanity-montana" },
      { name: "Sacramento State", sanityId: "sanity-sac-state" },
      { name: "Boise State", sanityId: "sanity-boise-state" },
      { name: "Idaho", sanityId: "sanity-idaho" },
    ])
    .returning();
  school.montana = schools[0]!.id;
  school.sacState = schools[1]!.id;
  school.boiseState = schools[2]!.id;
  school.idaho = schools[3]!.id;
});

afterEach(async () => {
  expect(await heldAdvisoryLocks()).toBe(0);
});

describe("pushPortal", () => {
  it("does nothing when nothing is pending", async () => {
    expect(await pushPortal({ trigger: "admin" })).toBeNull();
    expect(await db.select().from(portalPushesTable)).toEqual([]);
  });

  it("publishes a full window: one profile, one wire row per move", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    await move(recruitment.id, "offered", 3, school.idaho);
    const { event: firstCommit } = await move(
      recruitment.id,
      "committed",
      5,
      school.sacState,
    );
    await move(recruitment.id, "decommitted", 7, school.sacState);
    await move(recruitment.id, "committed", 9, school.boiseState);
    await move(recruitment.id, "enrolled", 14, school.boiseState);

    const result = await pushPortal({ trigger: "admin" });
    expect(result).toMatchObject({ playerCount: 1 });
    expect(result!.tags.sort()).toEqual(
      ["portal:players", "portal:football:2027", `player:${player.id}`].sort(),
    );

    // Profile
    const published = await publishedPlayer(player.id);
    expect(published).toMatchObject({
      slug: "jalen-brooks",
      redirectToPlayerId: null,
      pushId: result!.pushId,
    });
    const doc = publishedPlayerDocSchema.parse(published!.doc);
    const [sport] = doc.sports;
    expect(sport).toMatchObject({
      sportSlug: "football",
      position: "QB",
      heightIn: 74,
    });
    expect(
      sport!.enrollments.map((row) => [
        row.schoolId,
        row.startYear,
        row.endYear,
      ]),
    ).toEqual([
      [school.montana, 2025, 2026],
      [school.boiseState, 2027, undefined],
    ]);
    const [published2027] = sport!.recruitments;
    expect(published2027).toMatchObject({
      status: "enrolled",
      classAtEntry: "RS-SO",
      origin: { schoolId: school.montana },
      destination: { schoolId: school.boiseState },
    });
    expect(published2027!.events.map((event) => event.type)).toEqual([
      "entered",
      "committed",
      "decommitted",
      "committed",
      "enrolled",
    ]);
    expect(published2027!.offers.map((offer) => offer.schoolId)).toEqual([
      school.idaho,
    ]);

    // Wire: offers aren't moves; the dropped commitment stays, marked.
    const wire = await wireRows(player.id);
    expect(wire.map((row) => row.type)).toEqual([
      "entered",
      "committed",
      "decommitted",
      "committed",
      "enrolled",
    ]);
    for (const row of wire) publishedWireRowSchema.parse(row.row);
    expect(
      wire.filter((row) => row.superseded).map((row) => row.eventId),
    ).toEqual([firstCommit.id]);
    expect(publishedWireRowSchema.parse(wire[0]!.row)).toMatchObject({
      firstName: "Jalen",
      position: "QB",
      status: "enrolled",
      origin: { schoolId: school.montana },
    });

    // Everything that was pending is now accounted for.
    expect(await getPortalPendingSummary()).toEqual({
      players: 0,
      changes: 0,
      oldestPendingSince: null,
    });
  });

  it("marks the same commitments superseded as the reducer", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    await move(recruitment.id, "committed", 3, school.sacState);
    await move(recruitment.id, "signed", 4, school.sacState);
    await move(recruitment.id, "decommitted", 5, school.sacState);
    await move(recruitment.id, "committed", 6, school.idaho);
    await move(recruitment.id, "withdrew", 8);
    await pushPortal({ trigger: "admin" });

    const events = await getRecruitmentEvents(recruitment.id);
    const expected = reduceRecruitment(
      events.map((event) => ({ ...event, type: event.type as never })),
    ).supersededEventIds;
    const wire = await wireRows(player.id);
    expect(
      wire
        .filter((row) => row.superseded)
        .map((row) => row.eventId)
        .sort(),
    ).toEqual([...expected].sort());
    expect(expected).toHaveLength(3);
  });

  it("never publishes source fields", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    await move(recruitment.id, "committed", 5, school.sacState);
    await pushPortal({ trigger: "admin" });

    const text = JSON.stringify([
      (await publishedPlayer(player.id))!.doc,
      ...(await wireRows(player.id)).map((row) => row.row),
    ]);
    expect(text).not.toMatch(/source|private|example\.com|coach/i);
  });

  it("publishes only what was pushed, and only the players that changed", async () => {
    const jalen = await newPlayer();
    const marcus = await newPlayer("Marcus", "Whitfield");
    const { recruitment } = await enter(jalen.id);
    await enter(marcus.id);
    await pushPortal({ trigger: "admin" });
    const marcusBefore = await publishedPlayer(marcus.id);

    // A save waits for the next push.
    await move(recruitment.id, "committed", 5, school.sacState);
    expect(await wireRows(jalen.id)).toHaveLength(1);
    expect(await getPortalPendingSummary()).toMatchObject({
      players: 1,
      changes: 1,
    });

    const second = await pushPortal({ trigger: "admin" });
    expect(second).toMatchObject({ playerCount: 1 });
    expect(second!.tags).toContain(`player:${jalen.id}`);
    expect(second!.tags).not.toContain(`player:${marcus.id}`);
    expect(await wireRows(jalen.id)).toHaveLength(2);
    expect(await publishedPlayer(marcus.id)).toEqual(marcusBefore);
  });

  it("drops a voided move from the site on the next push", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    const { event } = await move(
      recruitment.id,
      "committed",
      5,
      school.sacState,
    );
    await pushPortal({ trigger: "admin" });
    await voidRecruitmentEvent({ eventId: event.id, reason: "Wrong player" });
    await pushPortal({ trigger: "admin" });

    expect((await wireRows(player.id)).map((row) => row.type)).toEqual([
      "entered",
    ]);
    const doc = publishedPlayerDocSchema.parse(
      (await publishedPlayer(player.id))!.doc,
    );
    expect(doc.sports[0]!.recruitments[0]!.status).toBe("entered");
  });

  it("takes hidden players off the site", async () => {
    const player = await newPlayer();
    await enter(player.id);
    await pushPortal({ trigger: "admin" });

    await db
      .update(playersTable)
      .set({ hiddenAt: new Date(), pendingSince: new Date() })
      .where(eq(playersTable.id, player.id));
    const result = await pushPortal({ trigger: "admin" });

    expect(await publishedPlayer(player.id)).toBeUndefined();
    expect(await wireRows(player.id)).toEqual([]);
    expect(result!.tags).toContain("portal:football:2027");
  });

  it("hides a player now, without a push, and shows them again at the next", async () => {
    const loser = await newPlayer("Jaylen", "Brooks");
    const player = await newPlayer();
    await enter(player.id);
    await db
      .update(playersTable)
      .set({ mergedIntoId: player.id, pendingSince: new Date() })
      .where(eq(playersTable.id, loser.id));
    await pushPortal({ trigger: "admin" });
    expect(await publishedPlayer(loser.id)).toBeDefined();

    const { tags } = await setPlayerHidden({
      playerId: player.id,
      hidden: true,
    });
    // Gone at once: the player, their wire rows, and the duplicate's redirect.
    expect(await publishedPlayer(player.id)).toBeUndefined();
    expect(await publishedPlayer(loser.id)).toBeUndefined();
    expect(await wireRows(player.id)).toEqual([]);
    expect(tags).toEqual(
      expect.arrayContaining([
        "portal:players",
        `player:${player.id}`,
        `player:${loser.id}`,
        "portal:football:2027",
      ]),
    );
    // The site refresh rides on the push retry path.
    const expired: string[][] = [];
    await expirePendingPortalPushes((pushTags) => {
      expired.push(pushTags);
    });
    expect(expired).toContainEqual(tags);

    // A push while hidden keeps them off.
    await pushPortal({ trigger: "admin" });
    expect(await publishedPlayer(player.id)).toBeUndefined();

    await setPlayerHidden({ playerId: player.id, hidden: false });
    expect(await publishedPlayer(player.id)).toBeUndefined();
    await pushPortal({ trigger: "admin" });
    expect(await publishedPlayer(player.id)).toBeDefined();
    expect((await publishedPlayer(loser.id))?.redirectToPlayerId).toBe(
      player.id,
    );
    expect(await wireRows(player.id)).not.toEqual([]);
  });

  it("guesses a transfer's first season from their class", async () => {
    const junior = await newPlayer();
    await enter(junior.id, { originStartYear: undefined, classAtEntry: "JR" });
    const typed = await newPlayer("Marcus", "Hill");
    await enter(typed.id, { originStartYear: 2023 });
    const years = await db
      .select({
        playerId: playersTable.id,
        startYear: playerEnrollmentsTable.startYear,
      })
      .from(playerEnrollmentsTable)
      .innerJoin(
        sql`public.player_sports ps`,
        sql`ps.id = ${playerEnrollmentsTable.playerSportId}`,
      )
      .innerJoin(playersTable, sql`${playersTable.id} = ps.player_id`);
    expect(years).toEqual(
      expect.arrayContaining([
        { playerId: junior.id, startYear: 2024 },
        { playerId: typed.id, startYear: 2023 },
      ]),
    );
  });

  it("edits an entry's details and a career's first season, as pending changes", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    await pushPortal({ trigger: "admin" });

    await updateRecruitmentDetails({
      playerId: player.id,
      recruitmentId: recruitment.id,
      classAtEntry: "JR",
      eligibilityYears: 2,
      isGradTransfer: true,
    });
    const [saved] = await db
      .select({
        classAtEntry: recruitmentsTable.classAtEntry,
        eligibilityYears: recruitmentsTable.eligibilityYears,
        isGradTransfer: recruitmentsTable.isGradTransfer,
      })
      .from(recruitmentsTable)
      .where(eq(recruitmentsTable.id, recruitment.id));
    expect(saved).toEqual({
      classAtEntry: "JR",
      eligibilityYears: 2,
      isGradTransfer: true,
    });

    const other = await newPlayer("Marcus", "Hill");
    await expect(
      updateRecruitmentDetails({
        playerId: other.id,
        recruitmentId: recruitment.id,
        classAtEntry: null,
        eligibilityYears: null,
        isGradTransfer: false,
      }),
    ).rejects.toMatchObject({ code: "recruitment_not_found" });

    const enrollmentId = recruitment.originEnrollmentId!;
    await updateEnrollmentStartYear({
      playerId: player.id,
      enrollmentId,
      startYear: 2024,
    });
    await expect(
      updateEnrollmentStartYear({
        playerId: other.id,
        enrollmentId,
        startYear: 2023,
      }),
    ).rejects.toMatchObject({ code: "enrollment_not_found" });

    await pushPortal({ trigger: "admin" });
    const doc = publishedPlayerDocSchema.parse(
      (await publishedPlayer(player.id))!.doc,
    );
    expect(doc.sports[0]!.enrollments[0]!.startYear).toBe(2024);
    expect(doc.sports[0]!.recruitments[0]!.isGradTransfer).toBe(true);
  });

  it("adds past schools before the one they left, and publishes the path", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id); // Montana, 2025–
    const base = {
      playerId: player.id,
      sportId,
      schoolId: null,
      schoolName: null,
    };

    // A typed JUCO, then a school on the list: oldest first on the site.
    await addPastEnrollment({
      ...base,
      schoolName: " Navarro College ",
      startYear: 2022,
      endYear: 2022,
    });
    await addPastEnrollment({
      ...base,
      schoolId: school.idaho,
      schoolName: "ignored when picked",
      startYear: 2023,
      endYear: 2024,
    });

    // Overlaps the current school, another past one, or runs backwards.
    for (const years of [
      { startYear: 2024, endYear: 2025 },
      { startYear: 2022, endYear: 2023 },
    ]) {
      await expect(
        addPastEnrollment({ ...base, schoolName: "Elsewhere", ...years }),
      ).rejects.toMatchObject({ code: "overlapping_years" });
    }
    await expect(
      addPastEnrollment({
        ...base,
        schoolName: "Elsewhere",
        startYear: 2020,
        endYear: 2019,
      }),
    ).rejects.toMatchObject({ code: "invalid_years" });
    await expect(
      addPastEnrollment({
        ...base,
        schoolName: " ",
        startYear: 2020,
        endYear: 2020,
      }),
    ).rejects.toMatchObject({ code: "missing_school" });
    const other = await newPlayer("Marcus", "Hill");
    await expect(
      addPastEnrollment({
        ...base,
        playerId: other.id,
        schoolName: "Elsewhere",
        startYear: 2020,
        endYear: 2020,
      }),
    ).rejects.toMatchObject({ code: "player_sport_not_found" });

    await pushPortal({ trigger: "admin" });
    const doc = publishedPlayerDocSchema.parse(
      (await publishedPlayer(player.id))!.doc,
    );
    expect(doc.sports[0]!.enrollments).toEqual([
      expect.objectContaining({
        schoolName: "Navarro College",
        startYear: 2022,
        endYear: 2022,
      }),
      expect.objectContaining({
        schoolId: school.idaho,
        startYear: 2023,
        endYear: 2024,
      }),
      expect.objectContaining({
        schoolId: school.montana,
        startYear: 2025,
      }),
    ]);
    const [entered] = await wireRows(player.id);
    expect(publishedWireRowSchema.parse(entered!.row).path).toEqual([
      { schoolName: "Navarro College" },
      { schoolId: school.idaho },
    ]);
    expect(recruitment.originEnrollmentId).not.toBeNull();
  });

  it("publishes a merged player as a redirect with no wire rows", async () => {
    const loser = await newPlayer("Jaylen", "Brooks");
    const survivor = await newPlayer();
    await enter(loser.id);
    await pushPortal({ trigger: "admin" });

    await db
      .update(playersTable)
      .set({ mergedIntoId: survivor.id, pendingSince: new Date() })
      .where(eq(playersTable.id, loser.id));
    await pushPortal({ trigger: "admin" });

    const published = await publishedPlayer(loser.id);
    expect(published).toMatchObject({
      redirectToPlayerId: survivor.id,
    });
    expect(publishedRedirectDocSchema.parse(published!.doc)).toEqual({
      v: 1,
      redirectToPlayerId: survivor.id,
    });
    expect(await wireRows(loser.id)).toEqual([]);
  });

  it("stamps every pending change with the push that published it", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    await move(recruitment.id, "committed", 5, school.sacState);
    const result = await pushPortal({ trigger: "cron" });

    const audit = await db
      .select({ pushId: playerAuditLogTable.pushId })
      .from(playerAuditLogTable);
    expect(audit).toHaveLength(3);
    expect(audit.every((row) => row.pushId === result!.pushId)).toBe(true);
    const [push] = await db.select().from(portalPushesTable);
    expect(push).toMatchObject({
      trigger: "cron",
      actorUserId: null,
      playerCount: 1,
      revalidatedAt: null,
    });
    expect(push!.tags).toEqual(result!.tags);
  });
});

describe("staged entries", () => {
  it("publishes a staged player as announced, then entered", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id, {
      staged: true,
      enteredAt: day(28, 2026),
    });
    expect(recruitment).toMatchObject({
      status: "announced",
      enteredAt: null,
    });

    await pushPortal({ trigger: "admin" });
    const staged = publishedPlayerDocSchema.parse(
      (await publishedPlayer(player.id))!.doc,
    );
    const [announced] = staged.sports[0]!.recruitments;
    expect(announced).toMatchObject({ status: "announced" });
    expect(announced!.enteredAt).toBeUndefined();
    const before = await wireRows(player.id);
    expect(before.map((row) => [row.type, row.row])).toEqual([
      ["announced", expect.objectContaining({ status: "announced" })],
    ]);
    // Source fields stay private, as on every row.
    expect(JSON.stringify(before)).not.toContain("private-source");

    await enterStagedRecruitment({
      recruitmentId: recruitment.id,
      occurredAt: day(4),
    });
    await pushPortal({ trigger: "admin" });

    const doc = publishedPlayerDocSchema.parse(
      (await publishedPlayer(player.id))!.doc,
    );
    const [published] = doc.sports[0]!.recruitments;
    expect(published).toMatchObject({ status: "entered" });
    expect(new Date(published!.enteredAt!)).toEqual(day(4));
    expect(published!.events.map((event) => event.type)).toEqual([
      "announced",
      "entered",
    ]);
    const after = await wireRows(player.id);
    expect(after.map((row) => row.type)).toEqual(["announced", "entered"]);
    // Every row carries the recruitment's current status.
    expect(
      after.every(
        (row) => publishedWireRowSchema.parse(row.row).status === "entered",
      ),
    ).toBe(true);
  });

  it("lists a player's earlier moves after their staged entry", async () => {
    const player = await newPlayer();
    const { recruitment: first } = await enter(player.id, {
      cycleYear: 2026,
      enteredAt: day(2, 2026),
    });
    await move(first.id, "enrolled", 20, school.idaho);
    const { recruitment: staged } = await enter(player.id, {
      origin: { schoolId: school.idaho },
      staged: true,
      enteredAt: day(28, 2026),
    });

    await pushPortal({ trigger: "admin" });
    const doc = publishedPlayerDocSchema.parse(
      (await publishedPlayer(player.id))!.doc,
    );
    // Newest first, though the staged one has no entry date.
    expect(doc.sports[0]!.recruitments.map((row) => row.id)).toEqual([
      staged.id,
      first.id,
    ]);
  });

  it("a staged player who never enters shows as withdrawn", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id, {
      staged: true,
      enteredAt: day(28, 2026),
    });
    await dropStagedRecruitment({
      recruitmentId: recruitment.id,
      occurredAt: day(3),
    });
    await pushPortal({ trigger: "admin" });
    const rows = await wireRows(player.id);
    expect(rows.map((row) => row.type)).toEqual(["announced", "withdrew"]);
    expect(publishedWireRowSchema.parse(rows.at(-1)!.row).status).toBe(
      "withdrawn",
    );
  });

  it("only a staged entry can be marked entered", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    await expect(
      enterStagedRecruitment({
        recruitmentId: recruitment.id,
        occurredAt: day(4),
      }),
    ).rejects.toMatchObject({ code: "not_staged" });
  });

  it("refuses offers and commitments while a player is only staged", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id, {
      staged: true,
      enteredAt: day(28, 2026),
    });
    await expect(
      move(recruitment.id, "committed", 3, school.idaho),
    ).rejects.toMatchObject({ code: "invalid_transition" });
  });

  it("switches an entered player back to announced, keeping the history", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id, { enteredAt: day(2) });
    await pushPortal({ trigger: "admin" });

    const { recruitment: staged } = await stageEnteredRecruitment({
      recruitmentId: recruitment.id,
    });
    expect(staged).toMatchObject({ status: "announced", enteredAt: null });
    const events = await getRecruitmentEvents(recruitment.id);
    expect(
      events.map((event) => [event.type, event.voidedAt !== null]),
    ).toEqual([
      ["entered", true],
      ["announced", false],
    ]);
    expect(events[1]).toMatchObject({
      occurredAt: day(2),
      sourceType: "social",
    });

    await pushPortal({ trigger: "admin" });
    expect((await wireRows(player.id)).map((row) => row.type)).toEqual([
      "announced",
    ]);
    // Already announced, or anything after entering: refused.
    await expect(
      stageEnteredRecruitment({ recruitmentId: recruitment.id }),
    ).rejects.toMatchObject({ code: "invalid_transition" });
    const other = await newPlayer("Marcus", "Hill");
    const { recruitment: moved } = await enter(other.id);
    await move(moved.id, "offered", 3, school.idaho);
    await expect(
      stageEnteredRecruitment({ recruitmentId: moved.id }),
    ).rejects.toMatchObject({ code: "invalid_transition" });
  });
});

describe("recordPastTransfer", () => {
  /** Idaho 2023–24, then Montana 2025–, with no transfer on file between them. */
  async function careerWithoutTransfer() {
    const player = await newPlayer();
    await enter(player.id, { staged: true, enteredAt: day(5, 2026) });
    await addPastEnrollment({
      playerId: player.id,
      sportId,
      schoolId: school.idaho,
      schoolName: null,
      startYear: 2023,
      endYear: 2024,
    });
    const career = await db
      .select()
      .from(playerEnrollmentsTable)
      .orderBy(asc(playerEnrollmentsTable.startYear));
    return { player, idaho: career[0]!, montana: career[1]! };
  }

  it("records a closed transfer between two schools and publishes it", async () => {
    const { player, idaho, montana } = await careerWithoutTransfer();
    const result = await recordPastTransfer({
      playerId: player.id,
      toEnrollmentId: montana.id,
      enteredAt: day(5, 2024),
      committedAt: day(20, 2024),
      classAtEntry: "SO",
      sourceType: "school",
    });
    expect(result.cycleYear).toBe(2025);

    const [transfer] = await db
      .select()
      .from(recruitmentsTable)
      .where(eq(recruitmentsTable.cycleYear, 2025));
    expect(transfer).toMatchObject({
      kind: "transfer",
      status: "enrolled",
      originEnrollmentId: idaho.id,
      originSchoolId: school.idaho,
      destinationSchoolId: school.montana,
      enteredAt: day(5, 2024),
      // Enrolled has no day of its own: it's filed at the last move.
      closedAt: day(20, 2024),
      classAtEntry: "SO",
    });
    const [linked] = await db
      .select({ via: playerEnrollmentsTable.viaRecruitmentId })
      .from(playerEnrollmentsTable)
      .where(eq(playerEnrollmentsTable.id, montana.id));
    expect(linked!.via).toBe(transfer!.id);
    // The staged 2027 entry is untouched and still the open one.
    const open = await db
      .select({ status: recruitmentsTable.status })
      .from(recruitmentsTable)
      .where(isNull(recruitmentsTable.closedAt));
    expect(open).toEqual([{ status: "announced" }]);

    await pushPortal({ trigger: "admin" });
    const doc = publishedPlayerDocSchema.parse(
      (await publishedPlayer(player.id))!.doc,
    );
    expect(doc.sports[0]!.recruitments.map((row) => row.status)).toEqual([
      "announced",
      "enrolled",
    ]);
    expect(
      (await wireRows(player.id)).map((row) => [row.cycleYear, row.type]),
    ).toEqual([
      [2025, "entered"],
      [2025, "committed"],
      [2025, "enrolled"],
      [2027, "announced"],
    ]);
  });

  it("refuses a recorded move, a missing earlier school, and dates out of order", async () => {
    const { player, idaho, montana } = await careerWithoutTransfer();
    const base = {
      playerId: player.id,
      toEnrollmentId: montana.id,
      enteredAt: day(5, 2024),
    };
    await expect(
      recordPastTransfer({ ...base, signedAt: day(1, 2024) }),
    ).rejects.toMatchObject({ code: "invalid_transition" });
    await expect(
      recordPastTransfer({ ...base, toEnrollmentId: idaho.id }),
    ).rejects.toMatchObject({ code: "enrollment_not_found" });
    const other = await newPlayer("Marcus", "Hill");
    await expect(
      recordPastTransfer({ ...base, playerId: other.id }),
    ).rejects.toMatchObject({ code: "enrollment_not_found" });

    await recordPastTransfer(base);
    await expect(recordPastTransfer(base)).rejects.toMatchObject({
      code: "transfer_exists",
    });
  });
});

describe("enrolled", () => {
  it("is a yes, filed at the entry's last move whatever date is sent", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    await move(recruitment.id, "committed", 5, school.boiseState);
    await move(recruitment.id, "signed", 9, school.boiseState);
    // An editor marks it weeks later; the date they send is ignored.
    await move(recruitment.id, "enrolled", 28, school.boiseState);
    const events = await getRecruitmentEvents(recruitment.id);
    expect(events.at(-1)).toMatchObject({
      type: "enrolled",
      occurredAt: day(9),
    });
    const [row] = await db
      .select({
        status: recruitmentsTable.status,
        closedAt: recruitmentsTable.closedAt,
      })
      .from(recruitmentsTable)
      .where(eq(recruitmentsTable.id, recruitment.id));
    expect(row).toEqual({ status: "enrolled", closedAt: day(9) });

    // It sorts right after the signing on the wire.
    await pushPortal({ trigger: "admin" });
    expect((await wireRows(player.id)).map((each) => each.type)).toEqual([
      "entered",
      "committed",
      "signed",
      "enrolled",
    ]);
  });
});

describe("push and save locking", () => {
  it("a save waits while a push runs", async () => {
    const player = await newPlayer();
    const { recruitment } = await enter(player.id);
    const push = await holdLock(
      sql`select pg_advisory_xact_lock(${PORTAL_PUSH_LOCK_SQL})`,
    );

    const save = move(recruitment.id, "committed", 5, school.sacState);
    await waitForAdvisoryLockWaiter();
    expect(await settledWithin(save, 200)).toBe("pending");

    push.release();
    await push.done;
    await expect(save).resolves.toBeDefined();
  });

  it("a push waits for an in-flight save", async () => {
    const player = await newPlayer();
    await enter(player.id);
    const save = await holdLock(
      sql`select pg_advisory_xact_lock_shared(${PORTAL_PUSH_LOCK_SQL})`,
    );

    const push = pushPortal({ trigger: "admin" });
    await waitForAdvisoryLockWaiter();
    expect(await settledWithin(push, 200)).toBe("pending");

    save.release();
    await save.done;
    await expect(push).resolves.toMatchObject({ playerCount: 1 });
  });

  it("two pushes run one after the other", async () => {
    const player = await newPlayer();
    await enter(player.id);
    const [first, second] = await Promise.all([
      pushPortal({ trigger: "admin" }),
      pushPortal({ trigger: "cron" }),
    ]);
    // One publishes; the other finds nothing left.
    expect([first, second].filter(Boolean)).toHaveLength(1);
  });
});

describe("expirePendingPortalPushes", () => {
  it("expires each push once and retries the ones that failed", async () => {
    const player = await newPlayer();
    await enter(player.id);
    const result = await pushPortal({ trigger: "admin" });

    const failing = await expirePendingPortalPushes(() => {
      throw new Error("revalidate endpoint returned 500");
    });
    expect(failing).toEqual({
      expired: 0,
      failed: [
        { pushId: result!.pushId, error: "revalidate endpoint returned 500" },
      ],
    });

    const expired: string[][] = [];
    const retry = await expirePendingPortalPushes((tags) => {
      expired.push(tags);
    });
    expect(retry).toEqual({ expired: 1, failed: [] });
    expect(expired).toEqual([result!.tags]);
    const [push] = await db
      .select()
      .from(portalPushesTable)
      .where(isNull(portalPushesTable.revalidatedAt));
    expect(push).toBeUndefined();

    expect(await expirePendingPortalPushes(() => {})).toEqual({
      expired: 0,
      failed: [],
    });
  });
});

describe("importPortalRows", () => {
  const row = (overrides: Record<string, unknown> = {}) => ({
    sport: "football",
    cycleYear: 2027,
    firstName: "Jalen",
    lastName: "Brooks",
    enteredAt: "2026-12-02T15:00:00.000Z",
    origin: "Montana",
    originStartYear: 2026,
    classAtEntry: "JR",
    sourceType: "social",
    ...overrides,
  });
  const outcomes = (results: Array<{ outcome: string }>) =>
    results.map((result) => result.outcome);

  it("previews without writing, then imports, and a re-run changes nothing", async () => {
    const rows = [row(), row({ firstName: "Marcus", lastName: "Sample" })];
    expect(outcomes(await importPortalRows(rows, { apply: false }))).toEqual([
      "created",
      "created",
    ]);
    expect(await db.select().from(playersTable)).toHaveLength(0);

    const imported = await importPortalRows(rows, { apply: true });
    expect(outcomes(imported)).toEqual(["created", "created"]);
    expect(imported[0]!.playerId).toBeDefined();
    const players = await db
      .select({ pendingSince: playersTable.pendingSince })
      .from(playersTable);
    expect(players.every((player) => player.pendingSince !== null)).toBe(true);

    expect(outcomes(await importPortalRows(rows, { apply: true }))).toEqual([
      "unchanged",
      "unchanged",
    ]);
    expect(await db.select().from(playersTable)).toHaveLength(2);
  });

  it("adds later moves, and switches an entered player to announced", async () => {
    await importPortalRows([row(), row({ firstName: "Marcus" })], {
      apply: true,
    });
    const results = await importPortalRows(
      [
        row({
          events: [
            {
              type: "committed",
              occurredAt: "2026-12-05T15:00:00.000Z",
              school: "Boise State",
            },
          ],
        }),
        row({ firstName: "Marcus", status: "announced" }),
      ],
      { apply: true },
    );
    expect(outcomes(results)).toEqual(["updated", "staged"]);
    const statuses = await db
      .select({ status: recruitmentsTable.status })
      .from(recruitmentsTable)
      .orderBy(asc(recruitmentsTable.id));
    expect(statuses.map((each) => each.status)).toEqual([
      "committed",
      "announced",
    ]);
  });

  it("enters announced players on their own dates, with their moves", async () => {
    await importPortalRows(
      [
        row({ status: "announced" }),
        row({ firstName: "Marcus", status: "announced" }),
      ],
      { apply: true },
    );
    const entered = [
      row({ status: "entered", enteredAt: "2026-12-08T15:00:00.000Z" }),
      row({
        firstName: "Marcus",
        status: "entered",
        enteredAt: "2026-12-09T15:00:00.000Z",
        events: [
          {
            type: "committed",
            occurredAt: "2026-12-12T15:00:00.000Z",
            school: "Boise State",
          },
        ],
      }),
    ];
    const entries = () =>
      db
        .select({
          id: recruitmentsTable.id,
          status: recruitmentsTable.status,
          enteredAt: recruitmentsTable.enteredAt,
        })
        .from(recruitmentsTable)
        .orderBy(asc(recruitmentsTable.id));

    const preview = await importPortalRows(entered, { apply: false });
    expect(preview.map((each) => [each.outcome, each.note])).toEqual([
      ["entered", "Announced → entered"],
      ["entered", "Announced → entered + committed"],
    ]);
    expect((await entries()).map((each) => each.status)).toEqual([
      "announced",
      "announced",
    ]);

    expect(outcomes(await importPortalRows(entered, { apply: true }))).toEqual([
      "entered",
      "entered",
    ]);
    const after = await entries();
    expect(after).toMatchObject([
      { status: "entered", enteredAt: new Date("2026-12-08T15:00:00.000Z") },
      { status: "committed", enteredAt: new Date("2026-12-09T15:00:00.000Z") },
    ]);
    const history = await getRecruitmentEvents(after[1]!.id);
    expect(history.map((event) => event.type).sort()).toEqual([
      "announced",
      "committed",
      "entered",
    ]);
    expect(outcomes(await importPortalRows(entered, { apply: true }))).toEqual([
      "unchanged",
      "unchanged",
    ]);
  });

  it("leaves a player announced when status is blank or the date is too early", async () => {
    await importPortalRows([row({ status: "announced" })], { apply: true });
    const results = await importPortalRows(
      [
        row({ statusGiven: false, enteredAt: "2026-12-08T15:00:00.000Z" }),
        row({ status: "entered", enteredAt: "2026-12-01T15:00:00.000Z" }),
      ],
      { apply: true },
    );
    expect(results).toMatchObject([
      { outcome: "skipped", note: expect.stringContaining("only announced") },
      { outcome: "skipped", note: expect.stringContaining("is before") },
    ]);
    const [entry] = await db
      .select({ status: recruitmentsTable.status })
      .from(recruitmentsTable);
    expect(entry).toEqual({ status: "announced" });
  });

  it("skips bad rows, unknown schools and namesakes elsewhere, and keeps going", async () => {
    const someone = await newPlayer();
    await enter(someone.id, { origin: { schoolId: school.idaho } });
    const results = await importPortalRows(
      [
        row({ enteredAt: "next Tuesday" }),
        row({ origin: "Nowhere Tech" }),
        row(),
        row({ newPlayer: true }),
      ],
      { apply: true, firstLine: 10 },
    );
    expect(results.map((result) => [result.line, result.outcome])).toEqual([
      [10, "skipped"],
      [11, "skipped"],
      [12, "skipped"],
      [13, "created"],
    ]);
    expect(results[0]!.note).toContain("enteredAt");
    expect(results[1]!.note).toContain("Nowhere Tech");
    expect(results[2]!.note).toContain(String(someone.id));
  });

  it("records an earlier transfer, adding the school they left", async () => {
    const [result] = await importPortalRows(
      [
        row({
          pastTransfers: [
            {
              from: "Idaho",
              fromStartYear: 2023,
              enteredAt: "2025-12-08T15:00:00.000Z",
              signedAt: "2025-12-20T15:00:00.000Z",
            },
          ],
        }),
      ],
      { apply: true },
    );
    expect(result!.outcome).toBe("created");
    expect(result!.past).toEqual([
      { outcome: "recorded", note: "Idaho → origin: the 2026 transfer" },
    ]);
    const career = await db
      .select({
        schoolId: playerEnrollmentsTable.schoolId,
        viaRecruitmentId: playerEnrollmentsTable.viaRecruitmentId,
      })
      .from(playerEnrollmentsTable)
      .orderBy(asc(playerEnrollmentsTable.startYear));
    expect(career.map((stint) => stint.schoolId)).toEqual([
      school.idaho,
      school.montana,
    ]);
    expect(career[1]!.viaRecruitmentId).not.toBeNull();
  });

  it("takes an earlier transfer's schools by id, and names them", async () => {
    const [result] = await importPortalRows(
      [
        row({
          pastTransfers: [
            {
              from: { schoolId: school.idaho },
              fromStartYear: 2023,
              to: { schoolId: school.montana },
              enteredAt: "2025-12-08T15:00:00.000Z",
            },
          ],
        }),
      ],
      { apply: true },
    );
    expect(result!.past).toEqual([
      { outcome: "recorded", note: "Idaho → Montana: the 2026 transfer" },
    ]);
  });

  it("adds an earlier school without its entry date, and no transfer", async () => {
    const past = { from: "Idaho", fromStartYear: 2023 };
    const [preview] = await importPortalRows([row({ pastTransfers: [past] })], {
      apply: false,
    });
    expect(preview!.past).toEqual([
      {
        outcome: "recorded",
        note: "Idaho → origin: adds the school; no transfer without past_entered_at",
      },
    ]);
    const [result] = await importPortalRows([row({ pastTransfers: [past] })], {
      apply: true,
    });
    expect(result!.past).toEqual([
      {
        outcome: "recorded",
        note: "Idaho → origin: added the school; no transfer without past_entered_at",
      },
    ]);
    const career = await db
      .select({
        schoolId: playerEnrollmentsTable.schoolId,
        viaRecruitmentId: playerEnrollmentsTable.viaRecruitmentId,
      })
      .from(playerEnrollmentsTable)
      .orderBy(asc(playerEnrollmentsTable.startYear));
    expect(career.map((stint) => stint.schoolId)).toEqual([
      school.idaho,
      school.montana,
    ]);
    // No made-up portal entry: the move to Montana stays unrecorded.
    expect(career[1]!.viaRecruitmentId).toBeNull();

    // Again: previewed and applied, the school is already there.
    for (const apply of [false, true]) {
      const [again] = await importPortalRows([row({ pastTransfers: [past] })], {
        apply,
      });
      expect(again!.past).toEqual([
        {
          outcome: "unchanged",
          note: "Idaho → origin: already in their career",
        },
      ]);
    }

    // The date turns up later: the transfer joins the school already there.
    const [dated] = await importPortalRows(
      [
        row({
          pastTransfers: [{ ...past, enteredAt: "2025-12-08T15:00:00.000Z" }],
        }),
      ],
      { apply: true },
    );
    expect(dated!.past).toEqual([
      { outcome: "recorded", note: "Idaho → origin: the 2026 transfer" },
    ]);
    const after = await db
      .select({
        schoolId: playerEnrollmentsTable.schoolId,
        viaRecruitmentId: playerEnrollmentsTable.viaRecruitmentId,
      })
      .from(playerEnrollmentsTable)
      .orderBy(asc(playerEnrollmentsTable.startYear));
    expect(after.map((stint) => stint.schoolId)).toEqual([
      school.idaho,
      school.montana,
    ]);
    expect(after[1]!.viaRecruitmentId).not.toBeNull();
  });

  it("previews a school-only earlier move on a known player", async () => {
    await importPortalRows([row()], { apply: true });
    const [preview] = await importPortalRows(
      [row({ pastTransfers: [{ from: "Idaho", fromStartYear: 2023 }] })],
      { apply: false },
    );
    expect(preview!.past).toEqual([
      {
        outcome: "recorded",
        note: "Idaho → origin: adds the school; no transfer without past_entered_at",
      },
    ]);
  });

  it("won't take committed or signed dates without the entry date", async () => {
    const [result] = await importPortalRows(
      [
        row({
          pastTransfers: [
            {
              from: "Idaho",
              fromStartYear: 2023,
              signedAt: "2025-12-20T15:00:00.000Z",
            },
          ],
        }),
      ],
      { apply: true },
    );
    expect(result!.past).toEqual([
      {
        outcome: "skipped",
        note: "Idaho → origin: committed and signed dates need past_entered_at",
      },
    ]);
  });

  /** Montana now, Sacramento State before it, Idaho before that. */
  const threeSchools = () => [
    {
      from: { schoolId: school.sacState },
      fromStartYear: 2024,
      enteredAt: "2025-12-08T15:00:00.000Z",
    },
    {
      from: { schoolId: school.idaho },
      to: { schoolId: school.sacState },
      fromStartYear: 2022,
      enteredAt: "2023-12-08T15:00:00.000Z",
    },
  ];
  const careerSchools = async () =>
    (
      await db
        .select({
          schoolId: playerEnrollmentsTable.schoolId,
          startYear: playerEnrollmentsTable.startYear,
          endYear: playerEnrollmentsTable.endYear,
          viaRecruitmentId: playerEnrollmentsTable.viaRecruitmentId,
        })
        .from(playerEnrollmentsTable)
        .orderBy(asc(playerEnrollmentsTable.startYear))
    ).map((stint) => [
      stint.schoolId,
      stint.startYear,
      stint.endYear,
      stint.viaRecruitmentId !== null,
    ]);

  it.each([
    ["latest first", false],
    ["oldest first", true],
  ])("imports two earlier transfers listed %s", async (_, reversed) => {
    const pastTransfers = reversed ? threeSchools().reverse() : threeSchools();
    const rows = [row({ pastTransfers })];
    const [preview] = await importPortalRows(rows, { apply: false });
    expect(outcomes(preview!.past)).toEqual(["recorded", "recorded"]);
    const [result] = await importPortalRows(rows, { apply: true });
    expect(outcomes(result!.past)).toEqual(["recorded", "recorded"]);
    expect(await careerSchools()).toEqual([
      [school.idaho, 2022, 2023, false],
      [school.sacState, 2024, 2025, true],
      [school.montana, 2026, null, true],
    ]);
    const [again] = await importPortalRows(rows, { apply: true });
    expect(outcomes(again!.past)).toEqual(["unchanged", "unchanged"]);
  });

  it("previews problems in a new player's earlier schools", async () => {
    const [result] = await importPortalRows(
      [
        row({
          pastTransfers: [
            { from: "Nowhere Tech", fromStartYear: 2024 },
            { from: "Idaho", fromStartYear: 2025, fromEndYear: 2026 },
            { from: "Boise State" },
          ],
        }),
      ],
      { apply: false },
    );
    expect(outcomes(result!.past)).toEqual(["skipped", "skipped", "skipped"]);
    expect(result!.past[0]!.note).toContain("isn't on our school list");
    expect(result!.past[1]!.note).toContain("overlaps");
    expect(result!.past[2]!.note).toContain("past_from_start_year");
  });

  describe("editing an imported row", () => {
    async function importOne(overrides: Record<string, unknown> = {}) {
      const before = row(overrides);
      const [result] = await importPortalRows([before], { apply: true });
      const playerId = result!.playerId!;
      const edit = (after: unknown, from: unknown = before) =>
        updateImportedPortalRow({ playerId, line: 1, before: from, after }, {});
      return { playerId, edit };
    }
    const committed = (name: string, at = "2026-12-05T15:00:00.000Z") => ({
      type: "committed",
      occurredAt: at,
      school: name,
    });
    const entryRow = async () =>
      (
        await db
          .select({
            id: recruitmentsTable.id,
            status: recruitmentsTable.status,
            enteredAt: recruitmentsTable.enteredAt,
            originSchoolId: recruitmentsTable.originSchoolId,
            destinationSchoolId: recruitmentsTable.destinationSchoolId,
            classAtEntry: recruitmentsTable.classAtEntry,
            eligibilityYears: recruitmentsTable.eligibilityYears,
          })
          .from(recruitmentsTable)
      )[0]!;

    it("saves bio, size, class, first season and origin school", async () => {
      const { playerId, edit } = await importOne({
        hometownCity: "Boise",
        weightLb: 200,
      });
      const result = await edit(
        row({
          lastName: "Brookes",
          origin: "Idaho",
          originStartYear: 2025,
          position: "QB",
          heightIn: 74,
          classAtEntry: "SR",
          eligibilityYears: 1,
          espnId: "123",
        }),
      );
      expect(result).toMatchObject({ outcome: "updated", playerId });
      const [player] = await db
        .select({
          lastName: playersTable.lastName,
          hometownCity: playersTable.hometownCity,
        })
        .from(playersTable);
      // The hometown was in the sheet and is now blank: cleared.
      expect(player).toEqual({ lastName: "Brookes", hometownCity: null });
      expect(await entryRow()).toMatchObject({
        originSchoolId: school.idaho,
        classAtEntry: "SR",
        eligibilityYears: 1,
      });
      expect(await careerSchools()).toEqual([
        [school.idaho, 2025, null, false],
      ]);
    });

    it("leaves alone what was never in the sheet, and a no-op writes nothing", async () => {
      const { playerId, edit } = await importOne();
      await updatePlayerBio({
        playerId,
        firstName: "Jalen",
        lastName: "Brooks",
        hometownCity: "Missoula",
      });
      const audits = async () =>
        (
          await db
            .select({ id: playerAuditLogTable.id })
            .from(playerAuditLogTable)
        ).length;
      const count = await audits();
      expect(await edit(row())).toMatchObject({ outcome: "unchanged" });
      expect(await audits()).toBe(count);
      await edit(row({ suffix: "Jr." }));
      const [player] = await db
        .select({
          suffix: playersTable.suffix,
          hometownCity: playersTable.hometownCity,
        })
        .from(playersTable);
      expect(player).toEqual({ suffix: "Jr.", hometownCity: "Missoula" });
    });

    it("swaps, moves and removes what happened after entering", async () => {
      const first = { events: [committed("Boise State")] };
      const { edit } = await importOne(first);
      const second = {
        // Same instant as the new entry date: order still holds.
        enteredAt: "2026-12-04T07:00:00.000Z",
        events: [
          committed("Idaho", "2026-12-04T07:00:00.000Z"),
          {
            type: "enrolled",
            occurredAt: "2026-12-04T07:00:00.000Z",
            school: "Idaho",
          },
        ],
      };
      expect(await edit(row(second))).toMatchObject({
        outcome: "updated",
        note: "Saved moves",
      });
      expect(await entryRow()).toMatchObject({
        status: "enrolled",
        enteredAt: new Date("2026-12-04T07:00:00.000Z"),
        destinationSchoolId: school.idaho,
      });
      expect((await careerSchools()).map(([id]) => id)).toEqual([
        school.montana,
        school.idaho,
      ]);
      await edit(row({ status: "announced" }), row(second));
      const entry = await entryRow();
      expect(entry).toMatchObject({
        status: "announced",
        destinationSchoolId: null,
      });
      expect(await careerSchools()).toEqual([
        [school.montana, 2026, null, false],
      ]);
      const live = (await getRecruitmentEvents(entry.id)).filter(
        (event) => event.voidedAt === null,
      );
      expect(live.map((event) => event.type)).toEqual(["announced"]);
    });

    it("keeps an offer added since, and refuses an edit that contradicts one", async () => {
      const { edit } = await importOne({ events: [committed("Boise State")] });
      const { id } = await entryRow();
      await recordRecruitmentEvent({
        recruitmentId: id,
        type: "offered",
        occurredAt: new Date("2026-12-03T15:00:00.000Z"),
        school: { schoolId: school.idaho },
      });
      await edit(row({ events: [] }));
      expect(await entryRow()).toMatchObject({ status: "entered" });
      const live = async () =>
        (await getRecruitmentEvents(id))
          .filter((event) => event.voidedAt === null)
          .map((event) => event.type);
      expect(await live()).toEqual(["entered", "offered"]);
      // The entry can't come after the offer: nothing changes.
      const refused = await edit(
        row({ enteredAt: "2026-12-10T15:00:00.000Z" }),
        row(),
      );
      expect(refused.outcome).toBe("failed");
      expect(await live()).toEqual(["entered", "offered"]);
    });

    it("adds earlier schools, then won't move the origin under a recorded transfer", async () => {
      const { edit } = await importOne();
      const withPast = row({ pastTransfers: threeSchools() });
      const result = await edit(withPast);
      expect(outcomes(result.past)).toEqual(["recorded", "recorded"]);
      expect(
        await edit(row({ origin: "Boise State" }), withPast),
      ).toMatchObject({ outcome: "failed" });
      expect(await entryRow()).toMatchObject({
        originSchoolId: school.montana,
      });
    });

    it("names what's invalid without saving", async () => {
      const { edit } = await importOne();
      const result = await edit(row({ lastName: "Changed", heightIn: 7 }));
      expect(result.outcome).toBe("skipped");
      expect(result.note).toContain("heightIn");
    });
  });
});
