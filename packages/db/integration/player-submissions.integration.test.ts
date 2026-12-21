import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { MAX_FILM_PER_SPORT } from "../src/portal/constants";
import { submissionPayloadSchema } from "../src/portal/submission";
import { addPlayerFilm } from "../src/queries/player-film";
import {
  countNewPlayerSubmissions,
  countPlayerSubmissionsByStatus,
  createPlayerSubmission,
  getPlayerSubmission,
  listPlayerSubmissions,
  reviewPlayerSubmission,
  SUBMISSIONS_PAGE_SIZE,
} from "../src/queries/player-submissions";
import { createPortalPlayer } from "../src/queries/portal-admin";
import { createUser } from "../src/queries/users";
import {
  playerFilmTable,
  playerSportsTable,
  playerSubmissionsTable,
  playersTable,
  publishedPlayersTable,
  sportsTable,
} from "../src/schema";
import { db, resetDatabase } from "./fixtures";

const payload = submissionPayloadSchema.parse({
  playerFirstName: "Test",
  playerLastName: "Player",
  sportSlug: "football",
  currentSchool: "Montana",
  move: "entered",
});
const submit = (email = "coach@example.test") =>
  createPlayerSubmission({
    submitterRole: "coach",
    submitterName: "Test Coach",
    submitterEmail: email,
    payload,
  });

beforeEach(async () => {
  await resetDatabase();
});

describe("player submissions", () => {
  it("stores a submission as new without touching players", async () => {
    const { id } = await submit();
    expect(await getPlayerSubmission(id)).toMatchObject({
      id,
      status: "new",
      submitterRole: "coach",
      submitterEmail: "coach@example.test",
      payload: { playerLastName: "Player", move: "entered" },
      matchedPlayerId: null,
    });
    expect(await countNewPlayerSubmissions()).toBe(1);
    expect(await db.select({ id: playersTable.id }).from(playersTable)).toEqual(
      [],
    );
    expect(
      await db
        .select({ id: publishedPlayersTable.playerId })
        .from(publishedPlayersTable),
    ).toEqual([]);
    expect(await getPlayerSubmission(999)).toBeNull();
  });

  it("lists by status, newest first, a page at a time", async () => {
    const ids: number[] = [];
    for (let n = 0; n < SUBMISSIONS_PAGE_SIZE + 2; n++) {
      ids.push((await submit(`s${n}@example.test`)).id);
    }
    const first = await listPlayerSubmissions({ status: "new" });
    expect(first.total).toBe(SUBMISSIONS_PAGE_SIZE + 2);
    expect(first.submissions).toHaveLength(SUBMISSIONS_PAGE_SIZE);
    expect(first.submissions[0]!.id).toBe(ids.at(-1));
    const rest = await listPlayerSubmissions({ status: "new", page: 2 });
    expect(rest.page).toBe(2);
    expect(rest.submissions.map((row) => row.id)).toEqual([ids[1], ids[0]]);
    expect(await countPlayerSubmissionsByStatus()).toEqual({
      new: SUBMISSIONS_PAGE_SIZE + 2,
    });
    expect(
      (await listPlayerSubmissions({ status: "spam" })).submissions,
    ).toEqual([]);
  });

  it("records who reviewed it and the player it was entered for", async () => {
    await createUser({ id: "u1", firstName: "James", lastName: "Singleton" });
    const player = await createPortalPlayer({
      firstName: "Test",
      lastName: "Player",
    });
    const { id } = await submit();
    expect(
      await reviewPlayerSubmission({
        id,
        status: "accepted",
        matchedPlayerId: player.id,
        reviewerUserId: "u1",
      }),
    ).toEqual({ film: null });
    const { submissions } = await listPlayerSubmissions({ status: "accepted" });
    expect(submissions[0]).toMatchObject({
      status: "accepted",
      matchedPlayerId: player.id,
      reviewer: "James Singleton",
    });
    expect(submissions[0]!.reviewedAt).toBeInstanceOf(Date);
    expect(await countNewPlayerSubmissions()).toBe(0);
    expect(
      await reviewPlayerSubmission({ id: 999, status: "spam" }),
    ).toBeNull();
  });

  it("keeps an unreadable payload in the inbox instead of failing", async () => {
    const { id } = await submit();
    await db.update(playerSubmissionsTable).set({ payload: { v: 99 } });
    expect((await getPlayerSubmission(id))!.payload).toBeNull();
    // No reviewer: the name is null, not an empty string.
    await reviewPlayerSubmission({
      id,
      status: "rejected",
      reviewNote: "junk",
    });
    const { submissions } = await listPlayerSubmissions({ status: "rejected" });
    expect(submissions[0]).toMatchObject({
      reviewer: null,
      reviewNote: "junk",
    });
  });
});

describe("a reported move's film link", () => {
  const filmUrl = "https://x.com/player/status/2122835662281883813";
  const withFilm = submissionPayloadSchema.parse({ ...payload, filmUrl });

  async function footballPlayer() {
    const sportId = randomUUID();
    await db
      .insert(sportsTable)
      .values({ id: sportId, slug: "football", name: "Football" });
    const player = await createPortalPlayer({
      firstName: "Test",
      lastName: "Player",
      entry: {
        kind: "transfer",
        sportId,
        cycleYear: 2027,
        origin: { schoolName: "Montana" },
        enteredAt: new Date("2026-12-02T15:00:00Z"),
      },
    });
    await db
      .update(playersTable)
      .set({ pendingSince: null })
      .where(eq(playersTable.id, player.id));
    return player;
  }
  const submitFilm = () =>
    createPlayerSubmission({
      submitterRole: "player",
      submitterName: "Test Player",
      submitterEmail: "p@example.test",
      payload: withFilm,
    });
  const film = () =>
    db
      .select({
        url: playerFilmTable.url,
        title: playerFilmTable.title,
        kind: playerFilmTable.kind,
      })
      .from(playerFilmTable);

  it("is added to the player when the move is accepted, and the player goes pending", async () => {
    const player = await footballPlayer();
    const { id } = await submitFilm();
    expect(
      await reviewPlayerSubmission({
        id,
        status: "accepted",
        matchedPlayerId: player.id,
      }),
    ).toEqual({ film: { status: "added" } });
    expect(await film()).toEqual([
      { url: filmUrl, title: "Highlights", kind: "highlights" },
    ]);
    const [row] = await db
      .select({ pendingSince: playersTable.pendingSince })
      .from(playersTable);
    expect(row!.pendingSince).not.toBeNull();

    // Accepting again keeps one copy.
    expect(
      await reviewPlayerSubmission({
        id,
        status: "accepted",
        matchedPlayerId: player.id,
      }),
    ).toEqual({ film: { status: "already_had" } });
    expect(await film()).toHaveLength(1);
  });

  it("is left alone when the move is rejected or has no player", async () => {
    const player = await footballPlayer();
    const { id } = await submitFilm();
    expect(
      await reviewPlayerSubmission({
        id,
        status: "rejected",
        matchedPlayerId: player.id,
      }),
    ).toEqual({ film: null });
    expect(await reviewPlayerSubmission({ id, status: "accepted" })).toEqual({
      film: null,
    });
    expect(await film()).toEqual([]);
  });

  it("never blocks the accept: a full film list or a missing sport is reported", async () => {
    const player = await footballPlayer();
    const [sport] = await db
      .select({ id: playerSportsTable.id })
      .from(playerSportsTable);
    for (let n = 0; n < MAX_FILM_PER_SPORT; n++) {
      await addPlayerFilm({
        playerId: player.id,
        playerSportId: sport!.id,
        url: `https://www.hudl.com/video/${n}`,
        title: `Film ${n}`,
        kind: "game",
      });
    }
    const { id } = await submitFilm();
    const result = await reviewPlayerSubmission({
      id,
      status: "accepted",
      matchedPlayerId: player.id,
    });
    expect(result?.film).toMatchObject({ status: "not_added" });
    expect((await getPlayerSubmission(id))!.status).toBe("accepted");

    const bare = await createPortalPlayer({
      firstName: "No",
      lastName: "Sport",
    });
    const second = await submitFilm();
    expect(
      await reviewPlayerSubmission({
        id: second.id,
        status: "accepted",
        matchedPlayerId: bare.id,
      }),
    ).toEqual({
      film: {
        status: "not_added",
        reason: "the player has no football record",
      },
    });
  });
});
