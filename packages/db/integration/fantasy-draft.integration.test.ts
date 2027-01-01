import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import {
  advanceDueDrafts,
  getDraftRoom,
  getLeagueForMember,
  lockLeague,
  makeDraftPick,
  moveQueuedAthlete,
  pollDraft,
  queueAthlete,
  scheduleDraft,
  setAutodraft,
  unqueueAthlete,
} from "../src/fantasy";
import {
  athletesTable,
  fantasyDraftQueueTable,
  fantasyRosterEntriesTable,
  fantasyTeamsTable,
} from "../src/schema";
import {
  BEFORE_SEASON,
  createAthletePool,
  createFantasySeason,
  createFantasyUser,
  expectFantasyError,
  type FantasySeason,
  leagueWith,
} from "./fantasy-fixtures";
import { db, resetDatabase } from "./fixtures";

let season: FantasySeason;
let ids: Record<string, string>;

const at = (seconds: number) =>
  new Date(BEFORE_SEASON.getTime() + seconds * 1000);

beforeEach(async () => {
  await resetDatabase();
  season = await createFantasySeason();
  ids = await createAthletePool(season, { QB: 6, RB: 8, WR: 8, K: 6 });
});

/** A locked four-team league whose draft starts at `at(0)`. */
async function liveDraft() {
  const league = await leagueWith(season, 4);
  await lockLeague({
    leagueId: league.leagueId,
    userId: league.commissioner,
    now: BEFORE_SEASON,
  });
  await scheduleDraft({
    leagueId: league.leagueId,
    userId: league.commissioner,
    startsAt: at(0),
    now: BEFORE_SEASON,
  });
  const view = await getLeagueForMember({
    leagueId: league.leagueId,
    userId: league.commissioner,
  });
  const teamsByPick = view!.teams.map((team) => team.id);
  const owners = await db
    .select({ id: fantasyTeamsTable.id, userId: fantasyTeamsTable.userId })
    .from(fantasyTeamsTable)
    .where(eq(fantasyTeamsTable.leagueId, league.leagueId));
  // userIds in draft order.
  const order = teamsByPick.map(
    (teamId) => owners.find((owner) => owner.id === teamId)!.userId,
  );
  return { ...league, teamsByPick, order };
}

async function rosterOf(teamId: string) {
  return db
    .select({
      name: athletesTable.name,
      slot: fantasyRosterEntriesTable.slot,
    })
    .from(fantasyRosterEntriesTable)
    .innerJoin(
      athletesTable,
      eq(athletesTable.id, fantasyRosterEntriesTable.athleteId),
    )
    .where(eq(fantasyRosterEntriesTable.teamId, teamId));
}

describe("starting the draft", () => {
  it("is scheduled at lock and goes live at its start time", async () => {
    const league = await leagueWith(season, 4);
    await lockLeague({
      leagueId: league.leagueId,
      userId: league.commissioner,
      now: BEFORE_SEASON,
    });
    expect(
      await pollDraft({ leagueId: league.leagueId, now: BEFORE_SEASON }),
    ).toMatchObject({ status: "scheduled", startsAt: null });
    await expectFantasyError(
      scheduleDraft({
        leagueId: league.leagueId,
        userId: league.members[1]!,
        startsAt: at(0),
        now: BEFORE_SEASON,
      }),
      "forbidden",
    );
    await scheduleDraft({
      leagueId: league.leagueId,
      userId: league.commissioner,
      startsAt: at(60),
      now: BEFORE_SEASON,
    });
    expect(
      await pollDraft({ leagueId: league.leagueId, now: at(59) }),
    ).toMatchObject({ status: "scheduled" });
    expect(
      await pollDraft({ leagueId: league.leagueId, now: at(61) }),
    ).toMatchObject({ status: "live", currentPick: 1, pickDeadline: at(120) });
    await expectFantasyError(
      scheduleDraft({
        leagueId: league.leagueId,
        userId: league.commissioner,
        startsAt: at(0),
        now: at(62),
      }),
      "closed",
    );
  });

  it("starts at once when scheduled in the past", async () => {
    const league = await leagueWith(season, 4);
    await lockLeague({
      leagueId: league.leagueId,
      userId: league.commissioner,
      now: BEFORE_SEASON,
    });
    await scheduleDraft({
      leagueId: league.leagueId,
      userId: league.commissioner,
      startsAt: at(-600),
      now: at(0),
    });
    expect(
      await pollDraft({ leagueId: league.leagueId, now: at(1) }),
    ).toMatchObject({ status: "live", pickDeadline: at(60) });
  });
});

describe("making picks", () => {
  it("takes picks in snake order and puts them on the roster", async () => {
    const draft = await liveDraft();
    const [first, second] = draft.order;
    await expectFantasyError(
      makeDraftPick({
        leagueId: draft.leagueId,
        userId: second!,
        athleteId: ids.QB1!,
        now: at(5),
      }),
      "not_your_turn",
    );
    await makeDraftPick({
      leagueId: draft.leagueId,
      userId: first!,
      athleteId: ids.QB1!,
      now: at(5),
    });
    expect(await rosterOf(draft.teamsByPick[0]!)).toEqual([
      { name: "QB1", slot: "QB" },
    ]);
    await expectFantasyError(
      makeDraftPick({
        leagueId: draft.leagueId,
        userId: second!,
        athleteId: ids.QB1!,
        now: at(6),
      }),
      "unavailable",
    );
    // The next clock runs from the last pick.
    expect(
      await pollDraft({ leagueId: draft.leagueId, now: at(6) }),
    ).toMatchObject({ currentPick: 2, pickDeadline: at(65) });

    const room = await getDraftRoom({
      leagueId: draft.leagueId,
      userId: second!,
    });
    expect(room?.onClockTeamId).toBe(draft.teamsByPick[1]);
    expect(room?.picks.map((pick) => pick.name)).toEqual(["QB1"]);
    expect(room?.available.map((a) => a.name)).not.toContain("QB1");
    // Best available first: week-1 points rank them.
    expect(room?.available[0]?.name).toMatch(/^(QB2|RB1|WR1)$/);
    expect(
      await getDraftRoom({
        leagueId: draft.leagueId,
        userId: await createFantasyUser(),
      }),
    ).toBeNull();
  });

  it("refuses a pick the roster has no room for", async () => {
    const draft = await liveDraft();
    const [first] = draft.order;
    await makeDraftPick({
      leagueId: draft.leagueId,
      userId: first!,
      athleteId: ids.K1!,
      now: at(1),
    });
    // Picks 2–7 go to the other three teams, there and back.
    const others = [1, 2, 3, 3, 2, 1].map((index) => draft.order[index]!);
    for (const [index, userId] of others.entries()) {
      await makeDraftPick({
        leagueId: draft.leagueId,
        userId,
        athleteId: ids[`RB${index + 1}`]!,
        now: at(2 + index),
      });
    }
    // Team one picks 8 and 9: a second kicker sits on the bench, a third has
    // nowhere to go.
    await makeDraftPick({
      leagueId: draft.leagueId,
      userId: first!,
      athleteId: ids.K2!,
      now: at(20),
    });
    await expectFantasyError(
      makeDraftPick({
        leagueId: draft.leagueId,
        userId: first!,
        athleteId: ids.K3!,
        now: at(21),
      }),
      "no_room",
    );
    expect(await rosterOf(draft.teamsByPick[0]!)).toEqual(
      expect.arrayContaining([
        { name: "K1", slot: "K" },
        { name: "K2", slot: "BENCH" },
      ]),
    );
  });

  it("lets only one of two simultaneous picks through", async () => {
    const draft = await liveDraft();
    const results = await Promise.allSettled(
      [ids.QB1!, ids.RB1!].map((athleteId) =>
        makeDraftPick({
          leagueId: draft.leagueId,
          userId: draft.order[0]!,
          athleteId,
          now: at(1),
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await rosterOf(draft.teamsByPick[0]!)).toHaveLength(1);
  });
});

describe("the clock", () => {
  it("picks for a team that runs out of time and keeps it on autodraft", async () => {
    const draft = await liveDraft();
    expect(
      await pollDraft({ leagueId: draft.leagueId, now: at(61) }),
    ).toMatchObject({ currentPick: 2, pickDeadline: at(120) });
    const [team] = await db
      .select({ autodraft: fantasyTeamsTable.autodraft })
      .from(fantasyTeamsTable)
      .where(eq(fantasyTeamsTable.id, draft.teamsByPick[0]!));
    expect(team?.autodraft).toBe(true);
    const roster = await rosterOf(draft.teamsByPick[0]!);
    // The best available at a position autodraft takes early: not a kicker.
    expect(roster).toHaveLength(1);
    expect(roster[0]?.name).not.toMatch(/^K/);
  });

  it("finishes a draft nobody shows up for, with sensible rosters", async () => {
    const draft = await liveDraft();
    expect(await advanceDueDrafts(at(60 * 60))).toBe(1);
    expect(
      await pollDraft({ leagueId: draft.leagueId, now: at(60 * 60) }),
    ).toMatchObject({ status: "complete", currentPick: 21 });
    const view = await getLeagueForMember({
      leagueId: draft.leagueId,
      userId: draft.commissioner,
    });
    expect(view?.status).toBe("in_season");
    for (const teamId of draft.teamsByPick) {
      const roster = await rosterOf(teamId);
      expect(roster.map((row) => row.slot).sort()).toEqual([
        "BENCH",
        "K",
        "QB",
        "RB",
        "WR",
      ]);
    }
    expect(await advanceDueDrafts(at(60 * 60 + 1))).toBe(0);
  });

  it("autodrafts from the queue first, at once when switched on", async () => {
    const draft = await liveDraft();
    const [first] = draft.order;
    for (const name of ["WR8", "RB8", "QB6"]) {
      await queueAthlete({
        leagueId: draft.leagueId,
        userId: first!,
        athleteId: ids[name]!,
      });
    }
    await moveQueuedAthlete({
      leagueId: draft.leagueId,
      userId: first!,
      athleteId: ids.RB8!,
      direction: -1,
    });
    await unqueueAthlete({
      leagueId: draft.leagueId,
      userId: first!,
      athleteId: ids.WR8!,
    });
    // Moving the top of the queue up does nothing.
    await moveQueuedAthlete({
      leagueId: draft.leagueId,
      userId: first!,
      athleteId: ids.RB8!,
      direction: -1,
    });
    const room = await getDraftRoom({
      leagueId: draft.leagueId,
      userId: first!,
    });
    expect(room?.queue.map((row) => row.name)).toEqual(["RB8", "QB6"]);

    await setAutodraft({
      leagueId: draft.leagueId,
      userId: first!,
      on: true,
      now: at(10),
    });
    expect(await rosterOf(draft.teamsByPick[0]!)).toEqual([
      { name: "RB8", slot: "RB" },
    ]);
    // The next team's clock started when the autopick was made.
    expect(
      await pollDraft({ leagueId: draft.leagueId, now: at(11) }),
    ).toMatchObject({ currentPick: 2, pickDeadline: at(60) });
  });

  it("clears queues when the draft ends and refuses queue changes after", async () => {
    const draft = await liveDraft();
    await queueAthlete({
      leagueId: draft.leagueId,
      userId: draft.order[0]!,
      athleteId: ids.QB6!,
    });
    await advanceDueDrafts(at(60 * 60));
    expect(
      await db
        .select({ id: fantasyDraftQueueTable.teamId })
        .from(fantasyDraftQueueTable),
    ).toEqual([]);
    await expectFantasyError(
      queueAthlete({
        leagueId: draft.leagueId,
        userId: draft.order[0]!,
        athleteId: ids.QB5!,
      }),
      "closed",
    );
    await expectFantasyError(
      makeDraftPick({
        leagueId: draft.leagueId,
        userId: draft.order[0]!,
        athleteId: ids.QB5!,
        now: at(60 * 60 + 5),
      }),
      "closed",
    );
  });
});
