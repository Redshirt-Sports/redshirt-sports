import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import {
  addBowlSeasonGames,
  BowlInputError,
  createBowlProjection,
  deleteDraftBowlProjection,
  getBowlProjection,
  getPublishedBowlProjection,
  getPublishedBowlProjections,
  listBowlSeasonGames,
  listPublishedBowlSeasons,
  removeBowlSeasonGame,
  setBowlPick,
  setBowlProjectionStatus,
  updateBowlSeasonGame,
} from "../src/queries/bowl-projections";
import { seasonsTable, usersTable } from "../src/schema";
import {
  createPollWeekFixture,
  db,
  FIXTURE_YEAR,
  type PollWeekFixture,
  resetDatabase,
} from "./fixtures";

let fixture: PollWeekFixture;
let seasonId: string;
let citrus: string;
let cure: string;

const bowl = (slug: string, name: string) => ({
  bowlSanityId: `bowl-${slug}`,
  name,
  shortName: name.replace(" Bowl", ""),
  slug,
  logo: null,
  siteLabel: null,
  tieIns: [],
});

beforeEach(async () => {
  await resetDatabase();
  fixture = await createPollWeekFixture({ weekCount: 2 });
  const [season] = await db
    .select({ id: seasonsTable.id })
    .from(seasonsTable)
    .where(eq(seasonsTable.sportId, fixture.sportId));
  seasonId = season!.id;
  await db.insert(usersTable).values(
    ["user-jane", "admin", "u"].map((id) => ({
      id,
      firstName: "Test",
      lastName: id,
    })),
  );
  await addBowlSeasonGames(seasonId, [
    bowl("citrus", "Cheez-It Citrus Bowl"),
    bowl("cure", "Cure Bowl"),
  ]);
  const games = await listBowlSeasonGames(seasonId);
  citrus = games.find((game) => game.slug === "citrus")!.id;
  cure = games.find((game) => game.slug === "cure")!.id;
});

const school = (index: number) => fixture.schoolIds[index]!;

function projection(weekIndex: number, copyFrom?: string) {
  return createBowlProjection({
    seasonId,
    kind: "projection",
    weekId: fixture.weekIds[weekIndex]!,
    authorSanityId: "author-jane",
    createdByUserId: "user-jane",
    copyFrom,
  });
}

function pick(
  projectionId: string,
  seasonGameId: string,
  side: "a" | "b",
  schoolId: string | null,
  replacesSchoolId: string | null = null,
) {
  return setBowlPick({
    projectionId,
    seasonGameId,
    side,
    schoolId,
    replacesSchoolId,
  });
}

async function picksOf(projectionId: string) {
  const detail = await getBowlProjection(projectionId);
  return Object.fromEntries(
    detail!.picks.map((row) => [
      `${row.seasonGameId === citrus ? "citrus" : "cure"}:${row.side}`,
      [row.team.schoolId, row.replaces?.schoolId ?? null],
    ]),
  );
}

describe("bowl season list", () => {
  it("keeps the name a bowl was set up with when Sanity renames it", async () => {
    await expect(
      addBowlSeasonGames(seasonId, [bowl("citrus", "Citrus Bowl")]),
    ).resolves.toBe(0);
    const games = await listBowlSeasonGames(seasonId);
    expect(games.find((game) => game.id === citrus)?.name).toBe(
      "Cheez-It Citrus Bowl",
    );
  });

  it("drops a kickoff's TBA flag without a date", async () => {
    await updateBowlSeasonGame({
      id: cure,
      name: "Cure Bowl",
      shortName: "Cure",
      siteLabel: null,
      kickoffAt: null,
      kickoffTimeTba: true,
      playoffRound: null,
    });
    const games = await listBowlSeasonGames(seasonId);
    expect(games.find((game) => game.id === cure)?.kickoffTimeTba).toBe(false);
  });

  it("leaves a playoff bowl out of writer projections but not the official lineup", async () => {
    await updateBowlSeasonGame({
      id: citrus,
      name: "Cheez-It Citrus Bowl",
      shortName: "Citrus",
      siteLabel: null,
      kickoffAt: null,
      kickoffTimeTba: false,
      playoffRound: "quarterfinal",
    });
    const id = await projection(0);
    await expect(pick(id, citrus, "a", school(0))).rejects.toBeInstanceOf(
      BowlInputError,
    );
    const detail = await getBowlProjection(id);
    expect(detail!.games.map((game) => game.id)).toEqual([cure]);

    const official = await createBowlProjection({
      seasonId,
      kind: "official",
      weekId: null,
      authorSanityId: null,
      createdByUserId: "admin",
    });
    await pick(official, citrus, "a", school(0));
    const lineup = await getBowlProjection(official);
    expect(lineup!.games.map((game) => game.id).sort()).toEqual(
      [citrus, cure].sort(),
    );
    expect(lineup!.picks).toHaveLength(1);
  });

  it("refuses a playoff round that doesn't exist", async () => {
    await expect(
      updateBowlSeasonGame({
        id: cure,
        name: "Cure Bowl",
        shortName: "Cure",
        siteLabel: null,
        kickoffAt: null,
        kickoffTimeTba: false,
        playoffRound: "final" as never,
      }),
    ).rejects.toBeInstanceOf(BowlInputError);
  });

  it("won't remove a bowl a published projection fills", async () => {
    const id = await projection(0);
    await pick(id, citrus, "a", school(0));
    await setBowlProjectionStatus({
      projectionId: id,
      status: "published",
      userId: "u",
    });
    await expect(removeBowlSeasonGame(citrus)).rejects.toBeInstanceOf(
      BowlInputError,
    );

    await setBowlProjectionStatus({
      projectionId: id,
      status: "draft",
      userId: "u",
    });
    await removeBowlSeasonGame(citrus);
    expect(await picksOf(id)).toEqual({});
  });
});

describe("bowl picks", () => {
  it("swaps a team already placed elsewhere, each keeping its replacement", async () => {
    const id = await projection(0);
    await pick(id, citrus, "a", school(0), school(5));
    await pick(id, cure, "b", school(1));

    await expect(pick(id, cure, "b", school(0))).resolves.toEqual({
      swappedWith: citrus,
    });
    expect(await picksOf(id)).toEqual({
      "citrus:a": [school(1), null],
      "cure:b": [school(0), null],
    });

    // Moving a team to an empty side just moves it.
    await expect(pick(id, citrus, "b", school(0))).resolves.toEqual({
      swappedWith: cure,
    });
    expect(await picksOf(id)).toEqual({
      "citrus:a": [school(1), null],
      "citrus:b": [school(0), null],
    });

    await pick(id, citrus, "b", null);
    expect(await picksOf(id)).toEqual({ "citrus:a": [school(1), null] });
  });

  it("refuses a team replacing itself and another season's bowl", async () => {
    const id = await projection(0);
    await expect(
      pick(id, citrus, "a", school(0), school(0)),
    ).rejects.toBeInstanceOf(BowlInputError);
    await expect(pick(id, "not-a-bowl", "a", school(0))).rejects.toBeInstanceOf(
      BowlInputError,
    );
  });
});

describe("bowl projections", () => {
  it("starts a new week from a copy and allows one per writer per week", async () => {
    const week1 = await projection(0);
    await pick(week1, citrus, "a", school(0), school(5));
    const week2 = await projection(1, week1);
    expect(await picksOf(week2)).toEqual({
      "citrus:a": [school(0), school(5)],
    });
    // The copy is its own: changing it leaves week 1 alone.
    await pick(week2, citrus, "a", school(2));
    expect((await picksOf(week1))["citrus:a"]).toEqual([school(0), school(5)]);

    await expect(projection(0)).rejects.toThrow(
      "That writer already has a projection for that week",
    );
  });

  it("allows one official lineup per season", async () => {
    const official = () =>
      createBowlProjection({
        seasonId,
        kind: "official",
        weekId: null,
        authorSanityId: null,
        createdByUserId: "admin",
      });
    await official();
    await expect(official()).rejects.toThrow(
      "This season already has an official lineup",
    );
  });

  it("shows only published projections, keeping the first publish time", async () => {
    const week1 = await projection(0);
    const week2 = await projection(1);
    expect(await getPublishedBowlProjection(week1)).toBeNull();
    expect(await listPublishedBowlSeasons(fixture.sportSlug)).toEqual([]);

    for (const id of [week1, week2]) {
      await setBowlProjectionStatus({
        projectionId: id,
        status: "published",
        userId: "u",
      });
    }
    const first = (await getBowlProjection(week2))!.projection.publishedAt;
    await setBowlProjectionStatus({
      projectionId: week2,
      status: "published",
      userId: "u",
    });
    expect((await getBowlProjection(week2))!.projection.publishedAt).toEqual(
      first,
    );

    const published = await getPublishedBowlProjections({
      sportSlug: fixture.sportSlug,
      year: FIXTURE_YEAR,
    });
    expect(published.official).toBeNull();
    expect(published.projections.map((row) => row.weekNumber)).toEqual([2, 1]);
    expect(await listPublishedBowlSeasons(fixture.sportSlug)).toEqual([
      FIXTURE_YEAR,
    ]);

    await expect(deleteDraftBowlProjection(week1)).rejects.toBeInstanceOf(
      BowlInputError,
    );
  });
});
