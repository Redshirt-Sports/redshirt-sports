import {
  type BoxScore,
  parseEspnBoxScore,
  parseEspnRoster,
} from "@redshirt-sports/clients/scores";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import game from "../../clients/src/scores/__tests__/fixtures/espn-fcs-2026-boxscore-idst-und.json";
import roster from "../../clients/src/scores/__tests__/fixtures/espn-fcs-2026-roster-und.json";
import { inactivateUnlisted, storeRoster, syncWeekStats } from "../src/fantasy";
import {
  athleteGameStatsTable,
  athletesTable,
  athleteWeekPointsTable,
  fantasyWeeksTable,
  gamesTable,
  seasonsTable,
} from "../src/schema";
import {
  createPollWeekFixture,
  db,
  type PollWeekFixture,
  resetDatabase,
} from "./fixtures";

const EVENT = "401934096";
let fixture: PollWeekFixture;
let weekId: string;

const box = () => parseEspnBoxScore(game, EVENT);

async function sync(source: BoxScore, opts: { awayLevel?: string } = {}) {
  if (opts.awayLevel) {
    await db
      .update(gamesTable)
      .set({ awayLevel: opts.awayLevel })
      .where(eq(gamesTable.sourceGameId, EVENT));
  }
  return syncWeekStats({
    sportId: fixture.sportId,
    weekId,
    fetchBoxScore: async () => structuredClone(source),
  });
}

async function points(name: string, preset = "ppr") {
  const [row] = await db
    .select({ points: athleteWeekPointsTable.points })
    .from(athleteWeekPointsTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, athleteWeekPointsTable.athleteId),
    )
    .where(
      and(
        eq(athletesTable.name, name),
        eq(athleteWeekPointsTable.preset, preset),
      ),
    );
  return row?.points ?? null;
}

beforeEach(async () => {
  await resetDatabase();
  fixture = await createPollWeekFixture();
  weekId = fixture.weekIds[0]!;
  const [season] = await db
    .select({ id: seasonsTable.id })
    .from(seasonsTable)
    .where(eq(seasonsTable.sportId, fixture.sportId));
  await db.insert(gamesTable).values({
    seasonId: season!.id,
    weekId,
    seasonType: 2,
    homeExternalId: "155",
    awayExternalId: "304",
    homeName: "North Dakota Fighting Hawks",
    awayName: "Idaho State Bengals",
    homeLevel: "FCS",
    awayLevel: "FCS",
    homeScore: 41,
    awayScore: 38,
    status: "final",
    kickoffAt: new Date("2026-11-28T19:00:00Z"),
    source: "espn",
    sourceGameId: EVENT,
    dedupeKey: "2026-11-28|155|304",
  });
  await db.insert(fantasyWeeksTable).values({
    seasonId: season!.id,
    number: 1,
    startsAt: new Date("2026-11-24T05:00:00Z"),
    endsAt: new Date("2026-12-01T05:00:00Z"),
    games: 1,
  });
});

describe("athlete stats ingest", () => {
  it("stores a box score and scores every preset", async () => {
    const result = await sync(box());
    expect(result.failures).toEqual([]);
    expect(result.games).toBe(1);
    expect(await points("Chedon James")).toBe(34.5);
    expect(await points("Kenten Laughman", "standard")).toBe(12);

    const [defense] = await db
      .select({
        kind: athletesTable.kind,
        position: athletesTable.fantasyPosition,
      })
      .from(athletesTable)
      .where(eq(athletesTable.externalId, "team-155"));
    expect(defense).toEqual({ kind: "team_defense", position: "DST" });
    expect(await points("North Dakota Fighting Hawks", "standard")).toBe(4);
  });

  it("rewrites and rescores nothing when the box score hasn't changed", async () => {
    await sync(box());
    const again = await sync(box());
    expect(again.lines).toBeGreaterThan(0);
    expect(again.athletes).toBe(0);
  });

  it("rescores only the athlete a stat correction touched", async () => {
    await sync(box());
    const corrected = box();
    const james = corrected.players.find((p) => p.name === "Chedon James")!;
    james.stats.receivingYards += 10;
    const result = await sync(corrected);
    expect(result.athletes).toBe(1);
    expect(await points("Chedon James")).toBe(35.5);
  });

  it("drops the line and points of a player removed from the box score", async () => {
    await sync(box());
    const corrected = box();
    corrected.players = corrected.players.filter(
      (p) => p.name !== "Chedon James",
    );
    await sync(corrected);
    expect(await points("Chedon James")).toBeNull();
    const lines = await db
      .select({ id: athleteGameStatsTable.id })
      .from(athleteGameStatsTable)
      .innerJoin(
        athletesTable,
        eq(athletesTable.id, athleteGameStatsTable.athleteId),
      )
      .where(eq(athletesTable.name, "Chedon James"));
    expect(lines).toEqual([]);
  });

  it("keeps a non-FCS opponent's players out of the pool", async () => {
    await sync(box(), { awayLevel: "FBS" });
    const idahoState = await db
      .select({ id: athletesTable.id })
      .from(athletesTable)
      .where(eq(athletesTable.teamExternalId, "304"));
    expect(idahoState).toEqual([]);
  });

  it("leaves roster data alone when a box score names a known athlete", async () => {
    const james = box().players.find((p) => p.name === "Chedon James")!;
    await db.insert(athletesTable).values({
      sportId: fixture.sportId,
      provider: "espn",
      externalId: james.externalId,
      name: "Chedon James",
      position: "WR",
      fantasyPosition: "WR",
      teamExternalId: "304",
    });
    await sync(box());
    const [row] = await db
      .select({ position: athletesTable.fantasyPosition })
      .from(athletesTable)
      .where(eq(athletesTable.externalId, james.externalId));
    expect(row?.position).toBe("WR");
  });
});

describe("roster sync", () => {
  const und = parseEspnRoster(roster, "155");

  async function statuses() {
    const rows = await db
      .select({
        externalId: athletesTable.externalId,
        status: athletesTable.status,
        position: athletesTable.fantasyPosition,
      })
      .from(athletesTable)
      .where(eq(athletesTable.teamExternalId, "155"));
    return new Map(rows.map((row) => [row.externalId, row]));
  }

  it("stores the roster plus one defense, with fantasy positions", async () => {
    const seenAt = new Date("2026-08-01T00:00:00Z");
    const stored = await storeRoster({
      sportId: fixture.sportId,
      roster: und,
      schoolId: fixture.schoolIds[0]!,
      seenAt,
    });
    expect(stored).toBe(und.athletes.length + 1);
    const rows = await statuses();
    expect(rows.get("team-155")?.position).toBe("DST");
    const rb = und.athletes.find((a) => a.position === "RB")!;
    expect(rows.get(rb.externalId)?.position).toBe("RB");
  });

  it("marks players a later sync no longer lists as inactive", async () => {
    const first = new Date("2026-08-01T00:00:00Z");
    const second = new Date("2026-08-08T00:00:00Z");
    await storeRoster({
      sportId: fixture.sportId,
      roster: und,
      schoolId: null,
      seenAt: first,
    });
    const [gone, ...kept] = und.athletes;
    await storeRoster({
      sportId: fixture.sportId,
      roster: { ...und, athletes: kept },
      schoolId: null,
      seenAt: second,
    });
    expect(await inactivateUnlisted(["155"], second)).toBe(1);

    const rows = await statuses();
    expect(rows.get(gone!.externalId)?.status).toBe("inactive");
    expect(rows.get(kept[0]!.externalId)?.status).toBe("active");
    // A defense is never inactivated by roster churn.
    expect(rows.get("team-155")?.status).toBe("active");
  });
});
