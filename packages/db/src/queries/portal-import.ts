import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { ZodError } from "zod";

import { primaryDb as db } from "../client";
import {
  guessOriginStartYear,
  isValidPosition,
  type PlayerClassCode,
} from "../portal/constants";
import {
  type PortalImportOutcome,
  type PortalImportPastOutcome,
  type PortalImportResult,
  type PortalImportRow,
  type PortalImportSchool,
  portalImportRowSchema,
} from "../portal/import";
import { normalizePlayerName } from "../portal/player-url";
import {
  playerEnrollmentsTable,
  playerExternalIdsTable,
  playerSportsTable,
  playersTable,
  recruitmentEventsTable,
  recruitmentsTable,
  schoolsTable,
} from "../schema";
import {
  addPlayerExternalId,
  removePlayerExternalId,
} from "./player-external-ids";
import { PortalWriteError } from "./players";
import {
  addPastEnrollment,
  createPortalPlayer,
  listPortalSports,
  searchPortalSchools,
  updateEnrollmentStartYear,
  updatePlayerBio,
  updatePlayerSport,
  updateRecruitmentDetails,
} from "./portal-admin";
import {
  openRecruitment,
  recordPastTransfer,
  recordRecruitmentEvents,
  replaceRecruitmentEvents,
  stageEnteredRecruitment,
  updateTransferOrigin,
} from "./recruitments";

/*
 * Import portal players in bulk, through the same writes admin makes one at a
 * time: every player is marked pending and goes live at the next push. A
 * preview (`apply: false`) does every lookup and writes nothing.
 *
 * Safe to run twice. A row matches an existing player by ESPN id, else by
 * exact name; a name-only match must also share the origin school. A matching
 * entry (same sport, cycle, kind) is reused, and only moves it lacks are
 * added. One who had only announced is entered when the row's status says so.
 * A name that matches a player we can't tie to the row is skipped as a
 * possible duplicate: `playerId` picks that player, `newPlayer` makes another.
 */

type ResolvedSchool = { schoolId: string } | { schoolName: string };
type School = { schoolId: string | null; schoolName: string | null };

const sameSchool = (stored: School, school: ResolvedSchool) =>
  "schoolId" in school
    ? stored.schoolId === school.schoolId
    : stored.schoolId === null &&
      stored.schoolName?.toLowerCase() === school.schoolName.toLowerCase();

const dayOf = (value: Date) => value.toISOString().slice(0, 10);

/** Same type, school and day. Enrolled has no day of its own: any will do. */
const isOnFile = (
  row: School & { type: string; occurredAt: Date },
  event: { type: string; occurredAt: Date; school: ResolvedSchool | null },
) =>
  row.type === event.type &&
  (event.type === "enrolled" ||
    dayOf(row.occurredAt) === dayOf(event.occurredAt)) &&
  (event.school === null
    ? row.schoolId === null && row.schoolName === null
    : sameSchool(row, event.school));

/** One school in a player's career. Ids and links are 0 for one a preview made up. */
type Stint = School & {
  id: number;
  startYear: number;
  endYear: number | null;
  viaRecruitmentId: number | null;
};

const newStint = (
  school: ResolvedSchool,
  startYear: number,
  endYear: number | null,
): Stint => ({
  id: 0,
  schoolId: "schoolId" in school ? school.schoolId : null,
  schoolName: "schoolName" in school ? school.schoolName : null,
  startYear,
  endYear,
  viaRecruitmentId: null,
});

/**
 * The stint a move led to. Someone can play at a school twice, so it's the
 * first one there after the season they started at the school they left, and
 * the latest when that isn't known.
 */
function stintAfter(
  career: Stint[],
  school: ResolvedSchool,
  fromStartYear: number | null | undefined,
) {
  const there = career
    .filter((stint) => sameSchool(stint, school))
    .sort((a, b) => a.startYear - b.startYear);
  return (
    (fromStartYear
      ? there.find((stint) => stint.startYear > fromStartYear)
      : undefined) ?? there.at(-1)
  );
}

const differs = <T extends object>(a: T, b: T) =>
  (Object.keys(b) as Array<keyof T>).some((key) => a[key] !== b[key]);

/** Stop an edit with a message for the admin. */
function refuse(message: string): never {
  throw new PortalWriteError("invalid_transition", message);
}

type PendingEvent = {
  type: PortalImportRow["events"][number]["type"];
  occurredAt: Date;
  school: ResolvedSchool | null;
};

export interface PortalImportOptions {
  /** False: look everything up and say what would happen, writing nothing. */
  apply: boolean;
  /** Save a school that isn't on our list by name. Off: such rows are skipped. */
  allowUnlistedSchools?: boolean;
  actorUserId?: string | null;
}

/** One import run: caches lookups across its rows. */
function importer(options: PortalImportOptions) {
  const { apply, actorUserId = null } = options;
  const schoolCache = new Map<string, ResolvedSchool | string>();
  const schoolNames = new Map<string, string>();
  let sportsBySlug: Map<string, { id: string; slug: string }> | null = null;

  async function sportFor(slug: string) {
    sportsBySlug ??= new Map(
      (await listPortalSports()).map((sport) => [sport.slug, sport]),
    );
    return sportsBySlug.get(slug) ?? null;
  }

  /** Our school for what the row says, or why there isn't one. */
  async function resolveSchool(
    input: PortalImportSchool,
  ): Promise<ResolvedSchool | string> {
    const key =
      typeof input === "string" ? input.toLowerCase() : `id:${input.schoolId}`;
    const cached = schoolCache.get(key);
    if (cached) return cached;
    let result: ResolvedSchool | string;
    if (typeof input !== "string") {
      const [found] = await db
        .select({ id: schoolsTable.id, name: schoolsTable.name })
        .from(schoolsTable)
        .where(eq(schoolsTable.id, input.schoolId));
      if (found?.name) schoolNames.set(found.id, found.name);
      result = found
        ? { schoolId: found.id }
        : `no school with id ${input.schoolId}`;
    } else {
      const matches = await db
        .select({ id: schoolsTable.id, name: schoolsTable.name })
        .from(schoolsTable)
        .where(
          sql`lower(${schoolsTable.name}) = ${key}
            or lower(${schoolsTable.shortName}) = ${key}
            or lower(${schoolsTable.abbreviation}) = ${key}`,
        )
        .limit(5);
      if (matches.length === 1 && matches[0]) {
        result = { schoolId: matches[0].id };
      } else if (matches.length > 1) {
        result = `"${input}" matches ${matches.map((m) => `${m.name} (${m.id})`).join(", ")}: put the id in its _school_id column`;
      } else if (options.allowUnlistedSchools) {
        result = { schoolName: input };
      } else {
        const near = await searchPortalSchools(input, 3);
        result = `"${input}" isn't on our school list${near.length ? `; close: ${near.map((s) => s.name).join(", ")}` : ""}`;
      }
    }
    schoolCache.set(key, result);
    return result;
  }

  /** A school as the file gave it; one given by id is shown by its name. */
  async function schoolLabel(input: PortalImportSchool) {
    if (typeof input === "string") return input;
    await resolveSchool(input);
    return schoolNames.get(input.schoolId) ?? input.schoolId;
  }

  /** Existing players for the row. `byName`: only the name matched. */
  async function findPlayers(row: PortalImportRow) {
    if (row.playerId) return { ids: [row.playerId], byName: false };
    if (row.espnId) {
      const [owner] = await db
        .select({ playerId: playerExternalIdsTable.playerId })
        .from(playerExternalIdsTable)
        .where(
          and(
            eq(playerExternalIdsTable.provider, "espn"),
            eq(playerExternalIdsTable.externalId, row.espnId),
          ),
        );
      if (owner) return { ids: [owner.playerId], byName: false };
    }
    if (row.newPlayer) return { ids: [] as number[], byName: false };
    const found = await db
      .select({ id: playersTable.id })
      .from(playersTable)
      .where(
        and(
          eq(
            playersTable.nameSearch,
            normalizePlayerName(row.firstName, row.lastName, row.suffix),
          ),
          isNull(playersTable.mergedIntoId),
        ),
      );
    return { ids: found.map((player) => player.id), byName: true };
  }

  /** The players' transfer entries for the row's sport and cycle. */
  function findEntries(
    playerIds: number[],
    sportId: string,
    cycleYear: number,
  ) {
    if (playerIds.length === 0) return Promise.resolve([]);
    return db
      .select({
        recruitmentId: recruitmentsTable.id,
        playerId: playerSportsTable.playerId,
        status: recruitmentsTable.status,
        statusAt: recruitmentsTable.statusAt,
        schoolId: recruitmentsTable.originSchoolId,
        schoolName: recruitmentsTable.originSchoolName,
      })
      .from(recruitmentsTable)
      .innerJoin(
        playerSportsTable,
        eq(playerSportsTable.id, recruitmentsTable.playerSportId),
      )
      .where(
        and(
          inArray(playerSportsTable.playerId, playerIds),
          eq(playerSportsTable.sportId, sportId),
          eq(recruitmentsTable.cycleYear, cycleYear),
          eq(recruitmentsTable.kind, "transfer"),
        ),
      );
  }

  /** Players among `playerIds` currently at `origin` in the sport. */
  async function playersAtSchool(
    playerIds: number[],
    sportId: string,
    origin: ResolvedSchool,
  ) {
    if (playerIds.length === 0) return [];
    const current = await db
      .select({
        playerId: playerSportsTable.playerId,
        schoolId: playerEnrollmentsTable.schoolId,
        schoolName: playerEnrollmentsTable.schoolName,
      })
      .from(playerEnrollmentsTable)
      .innerJoin(
        playerSportsTable,
        eq(playerSportsTable.id, playerEnrollmentsTable.playerSportId),
      )
      .where(
        and(
          inArray(playerSportsTable.playerId, playerIds),
          eq(playerSportsTable.sportId, sportId),
          isNull(playerEnrollmentsTable.endYear),
        ),
      );
    return [
      ...new Set(
        current
          .filter((stint) => sameSchool(stint, origin))
          .map((stint) => stint.playerId),
      ),
    ];
  }

  /** An entry's moves that haven't been undone, oldest first. */
  function liveEvents(recruitmentId: number) {
    return db
      .select({
        id: recruitmentEventsTable.id,
        type: recruitmentEventsTable.type,
        occurredAt: recruitmentEventsTable.occurredAt,
        schoolId: recruitmentEventsTable.schoolId,
        schoolName: recruitmentEventsTable.schoolName,
      })
      .from(recruitmentEventsTable)
      .where(
        and(
          eq(recruitmentEventsTable.recruitmentId, recruitmentId),
          isNull(recruitmentEventsTable.voidedAt),
        ),
      )
      .orderBy(recruitmentEventsTable.occurredAt, recruitmentEventsTable.id);
  }

  /** The row's moves the entry doesn't have yet. */
  async function newEvents(recruitmentId: number, events: PendingEvent[]) {
    const stored = await liveEvents(recruitmentId);
    return events.filter(
      (event) => !stored.some((row) => isOnFile(row, event)),
    );
  }

  function careerOf(playerId: number, sportId: string) {
    return db
      .select({
        id: playerEnrollmentsTable.id,
        schoolId: playerEnrollmentsTable.schoolId,
        schoolName: playerEnrollmentsTable.schoolName,
        startYear: playerEnrollmentsTable.startYear,
        endYear: playerEnrollmentsTable.endYear,
        viaRecruitmentId: playerEnrollmentsTable.viaRecruitmentId,
      })
      .from(playerEnrollmentsTable)
      .innerJoin(
        playerSportsTable,
        eq(playerSportsTable.id, playerEnrollmentsTable.playerSportId),
      )
      .where(
        and(
          eq(playerSportsTable.playerId, playerId),
          eq(playerSportsTable.sportId, sportId),
        ),
      );
  }

  /** The row's sport, schools and moves looked up, or why it can't be saved. */
  async function resolveRow(row: PortalImportRow) {
    const skip = (note: string) => ({ problem: note }) as const;
    const sport = await sportFor(row.sport);
    if (!sport) return skip(`"${row.sport}" isn't a portal sport`);
    if (row.position && !isValidPosition(sport.slug, row.position)) {
      return skip(`${row.position} isn't a ${sport.slug} position`);
    }
    const origin = await resolveSchool(row.origin);
    if (typeof origin === "string") return skip(`Origin school: ${origin}`);

    const announced = row.status === "announced";
    const events: PendingEvent[] = [];
    for (const event of [...row.events].sort(
      (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime(),
    )) {
      const school = event.school ? await resolveSchool(event.school) : null;
      if (typeof school === "string") return skip(`${event.type}: ${school}`);
      events.push({ type: event.type, occurredAt: event.occurredAt, school });
    }
    if (announced && events.length > 0) {
      return skip(
        "An announced player can't have moves yet: clear status or the moves",
      );
    }
    if (events.some((event) => event.occurredAt < row.enteredAt)) {
      return skip("A move is dated before entered_at");
    }
    return { sport, origin, announced, events };
  }

  /** The row's own entry: the player, opened or created, and their moves. */
  async function importEntry(row: PortalImportRow): Promise<{
    outcome: PortalImportOutcome;
    note: string;
    playerId?: number;
    sportId?: string;
    origin?: ResolvedSchool;
  }> {
    const resolved = await resolveRow(row);
    if ("problem" in resolved) {
      return { outcome: "skipped", note: resolved.problem };
    }
    const { sport, origin, announced, events } = resolved;

    const source = {
      sourceType: row.sourceType ?? null,
      sourceUrl: row.sourceUrl ?? null,
      sourceNote: row.sourceNote ?? null,
    };
    const entry = {
      kind: "transfer" as const,
      sportId: sport.id,
      cycleYear: row.cycleYear,
      origin,
      originStartYear: row.originStartYear ?? undefined,
      enteredAt: row.enteredAt,
      classAtEntry: row.classAtEntry ?? null,
      eligibilityYears: row.eligibilityYears ?? null,
      isGradTransfer: row.isGradTransfer ?? false,
      staged: announced,
      attributes: {
        position: row.position ?? undefined,
        heightIn: row.heightIn ?? undefined,
        weightLb: row.weightLb ?? undefined,
      },
      actorUserId,
      ...source,
    };
    const toRecord = (recruitmentId: number, pending: PendingEvent[]) =>
      pending.map((event) => ({
        recruitmentId,
        type: event.type,
        occurredAt: event.occurredAt,
        school: event.school,
        actorUserId,
        ...source,
      }));
    const moves = (pending: PendingEvent[]) =>
      pending.length
        ? ` + ${pending.map((event) => event.type).join(", ")}`
        : "";
    const found = { sportId: sport.id, origin };

    const { ids: candidates, byName } = await findPlayers(row);
    const entries = (
      await findEntries(candidates, sport.id, row.cycleYear)
    ).filter((each) => !byName || sameSchool(each, origin));
    if (entries.length > 1) {
      return {
        outcome: "skipped",
        note: `Possible duplicates: players ${entries.map((each) => each.playerId).join(", ")} have this entry. Put one in player_id`,
      };
    }

    // 1. They already have this entry: add only what it's missing.
    const existing = entries[0];
    if (existing) {
      const at = { ...found, playerId: existing.playerId };
      if (announced) {
        if (existing.status === "announced") {
          return { ...at, outcome: "unchanged", note: "Announced already" };
        }
        if (existing.status !== "entered") {
          return {
            ...at,
            outcome: "skipped",
            note: `Already ${existing.status}: can't go back to announced`,
          };
        }
        if (apply) {
          await stageEnteredRecruitment({
            recruitmentId: existing.recruitmentId,
            actorUserId,
          });
        }
        return { ...at, outcome: "staged", note: "Entered → announced" };
      }
      const pending = await newEvents(existing.recruitmentId, events);
      // Withdrawing is the one move an announced player can make.
      const onlyWithdrew =
        pending.length > 0 &&
        pending.every((event) => event.type === "withdrew");
      if (
        existing.status === "announced" &&
        (row.statusGiven || !onlyWithdrew)
      ) {
        // No playerId on these: editing the row then imports it again.
        if (!row.statusGiven) {
          return {
            outcome: "skipped",
            note: `Player ${existing.playerId} has only announced. Fill in status: entered to enter them, announced to leave them`,
          };
        }
        if (row.enteredAt < existing.statusAt) {
          return {
            outcome: "skipped",
            note: `entered_at is before player ${existing.playerId} announced. If it was the same day, add the time`,
          };
        }
        if (apply) {
          // All or none, so a refused move doesn't leave them half imported.
          await replaceRecruitmentEvents({
            recruitmentId: existing.recruitmentId,
            voidEventIds: [],
            add: [
              {
                type: "entered" as const,
                occurredAt: row.enteredAt,
                school: null,
              },
              ...pending,
            ].map((event) => ({ ...event, ...source })),
            actorUserId,
          });
        }
        const sameTime =
          row.enteredAt.getTime() === existing.statusAt.getTime()
            ? " (entered_at is the time they announced: check it)"
            : "";
        return {
          ...at,
          outcome: "entered",
          note: `Announced → entered${moves(pending)}${sameTime}`,
        };
      }
      if (pending.length === 0) {
        return {
          ...at,
          outcome: "unchanged",
          note: `On file (${existing.status})`,
        };
      }
      if (apply) {
        await recordRecruitmentEvents(
          toRecord(existing.recruitmentId, pending),
        );
      }
      return {
        ...at,
        outcome: "updated",
        note: `Adds ${pending.map((event) => event.type).join(", ")}`,
      };
    }

    // 2. A player we have, at the school they're leaving: open their entry.
    const atOrigin = row.playerId
      ? [row.playerId]
      : await playersAtSchool(candidates, sport.id, origin);
    if (atOrigin.length > 1) {
      return {
        outcome: "skipped",
        note: `Possible duplicates at that school: players ${atOrigin.join(", ")}. Put one in player_id`,
      };
    }
    const known = atOrigin[0] ?? (row.espnId ? candidates[0] : undefined);
    if (known !== undefined) {
      const at = { ...found, playerId: known };
      if (!apply) {
        return { ...at, outcome: "opened", note: `New entry${moves(events)}` };
      }
      const opened = await openRecruitment({ ...entry, playerId: known });
      if (events.length > 0) {
        await recordRecruitmentEvents(toRecord(opened.recruitment.id, events));
      }
      return { ...at, outcome: "opened", note: `New entry${moves(events)}` };
    }

    // 3. Same name, but nothing ties them to this row.
    if (candidates.length > 0 && !row.newPlayer) {
      return {
        outcome: "skipped",
        note: `Name matches players ${candidates.join(", ")} at another school. Put one in player_id, or new_player: yes`,
      };
    }

    // 4. A new player.
    if (!apply) {
      return {
        ...found,
        outcome: "created",
        note: `New player${moves(events)}`,
      };
    }
    const created = await createPortalPlayer({
      firstName: row.firstName,
      lastName: row.lastName,
      suffix: row.suffix,
      hometownCity: row.hometownCity,
      hometownState: row.hometownState,
      highSchoolName: row.highSchool,
      entry,
      actorUserId,
    });
    if (row.espnId) {
      await addPlayerExternalId({
        playerId: created.id,
        provider: "espn",
        externalId: row.espnId,
        actorUserId,
      });
    }
    if (events.length > 0) {
      const [made] = await findEntries([created.id], sport.id, row.cycleYear);
      if (!made) throw new Error("New entry not found after create.");
      await recordRecruitmentEvents(toRecord(made.recruitmentId, events));
    }
    return {
      ...found,
      playerId: created.id,
      outcome: "created",
      note: `New player${moves(events)}`,
    };
  }

  /**
   * The row's earlier transfers, once its player exists. Results are in the
   * row's order. They're worked latest first, since each needs the school it
   * led to in the career already. A preview keeps the career it would leave
   * in memory, so a chain of schools is checked the way it would be saved.
   */
  async function importPast(
    row: PortalImportRow,
    player: { playerId?: number; sportId?: string; origin?: ResolvedSchool },
  ): Promise<PortalImportResult["past"]> {
    const { playerId, sportId, origin } = player;
    const results: PortalImportResult["past"] = [];
    const order = row.pastTransfers
      .map((past, index) => ({ past, index }))
      .sort((a, b) =>
        a.past.fromStartYear && b.past.fromStartYear
          ? b.past.fromStartYear - a.past.fromStartYear || a.index - b.index
          : a.index - b.index,
      );
    let career: Stint[] =
      playerId && sportId ? await careerOf(playerId, sportId) : [];
    if (!apply && origin && !career.some((stint) => stint.endYear === null)) {
      career.push(
        newStint(
          origin,
          row.originStartYear ??
            guessOriginStartYear(row.cycleYear, row.classAtEntry),
          null,
        ),
      );
    }

    for (const { past, index } of order) {
      const label = `${await schoolLabel(past.from)} → ${past.to ? await schoolLabel(past.to) : "origin"}`;
      const done = (outcome: PortalImportPastOutcome, note: string) => {
        results[index] = { outcome, note: `${label}: ${note}` };
      };
      const dates = [past.enteredAt, past.committedAt, past.signedAt].filter(
        (value): value is Date => value instanceof Date,
      );
      if (dates.some((value, i) => i > 0 && value < (dates[i - 1] as Date))) {
        done("skipped", "dates must run entered, committed, signed");
        continue;
      }
      // Just the school: a transfer needs the day they entered.
      const schoolOnly = !past.enteredAt;
      if (schoolOnly && dates.length > 0) {
        done("skipped", "committed and signed dates need past_entered_at");
        continue;
      }
      if (!sportId || !origin || (apply && !playerId)) {
        done("skipped", "player not found");
        continue;
      }
      try {
        const from = await resolveSchool(past.from);
        const to = past.to ? await resolveSchool(past.to) : origin;
        if (typeof from === "string" || typeof to === "string") {
          done("skipped", typeof from === "string" ? from : (to as string));
          continue;
        }
        const toStint = stintAfter(career, to, past.fromStartYear);
        if (!toStint) {
          done("skipped", "no stint at the school they moved to");
          continue;
        }
        if (toStint.viaRecruitmentId !== null) {
          done("unchanged", "already recorded");
          continue;
        }
        const inCareer = career.some(
          (stint) =>
            sameSchool(stint, from) && stint.startYear < toStint.startYear,
        );
        if (!inCareer) {
          if (!past.fromStartYear) {
            done(
              "skipped",
              "that school isn't in their career: fill in past_from_start_year",
            );
            continue;
          }
          const startYear = past.fromStartYear;
          const endYear = past.fromEndYear ?? toStint.startYear - 1;
          if (apply && playerId) {
            await addPastEnrollment({
              playerId,
              sportId,
              schoolId: "schoolId" in from ? from.schoolId : null,
              schoolName: "schoolName" in from ? from.schoolName : null,
              startYear,
              endYear,
              actorUserId,
            });
            career = await careerOf(playerId, sportId);
          } else {
            if (endYear < startYear) {
              done(
                "skipped",
                `last season there (${endYear}) is before the first (${startYear})`,
              );
              continue;
            }
            const overlap = career.find(
              (stint) =>
                stint.startYear <= endYear &&
                (stint.endYear ?? Number.POSITIVE_INFINITY) >= startYear,
            );
            if (overlap) {
              done(
                "skipped",
                `${startYear}–${endYear} overlaps another school (${overlap.startYear}–${overlap.endYear ?? "now"})`,
              );
              continue;
            }
            career.push(newStint(from, startYear, endYear));
          }
        }
        if (!past.enteredAt) {
          done(
            inCareer ? "unchanged" : "recorded",
            inCareer
              ? "already in their career"
              : `${apply ? "added" : "adds"} the school; no transfer without past_entered_at`,
          );
          continue;
        }
        if (!apply || !playerId) {
          // Marks the stint as explained, as recording the transfer will.
          toStint.viaRecruitmentId = 0;
          done(
            "recorded",
            `${inCareer ? "" : "adds the school, then "}the ${toStint.startYear} transfer`,
          );
          continue;
        }
        const result = await recordPastTransfer({
          playerId,
          toEnrollmentId: toStint.id,
          enteredAt: past.enteredAt,
          committedAt: past.committedAt ?? null,
          signedAt: past.signedAt ?? null,
          classAtEntry: past.classAtEntry ?? null,
          isGradTransfer: past.isGradTransfer,
          sourceType: row.sourceType ?? null,
          sourceUrl: row.sourceUrl ?? null,
          sourceNote: row.sourceNote ?? null,
          actorUserId,
        });
        career = await careerOf(playerId, sportId);
        done("recorded", `the ${result.cycleYear} transfer`);
      } catch (error) {
        done("failed", errorText(error));
      }
    }
    return results;
  }

  /**
   * Save an edit to a row that was already imported. Everything the edited row
   * fills in ends up on the player; a field is cleared only when `before` had
   * it and `after` doesn't, so what was never in the sheet stays as it is.
   * Every step compares with what's on file, so saving again after a failure
   * picks up where it stopped.
   */
  async function updateImported(
    playerId: number,
    before: PortalImportRow,
    after: PortalImportRow,
  ): Promise<{ changed: string[]; past: PortalImportResult["past"] }> {
    if (before.sport !== after.sport || before.cycleYear !== after.cycleYear) {
      refuse("Sport and cycle can't change after the import");
    }
    const was = await resolveRow(before);
    const now = await resolveRow(after);
    if ("problem" in now) refuse(now.problem);
    if ("problem" in was) refuse(was.problem);
    const sportId = now.sport.id;
    const entries = await findEntries([playerId], sportId, after.cycleYear);
    const [entry] = entries;
    if (!entry || entries.length > 1) {
      refuse(
        entry
          ? "They have more than one entry this cycle: edit it on their page"
          : "Their portal entry is gone",
      );
    }
    const changed: string[] = [];
    /** What a field should be: as typed, cleared if it was typed before, else as on file. */
    const merged = <T>(next: T | null | undefined, last: unknown, saved: T) =>
      next ?? (last === null || last === undefined ? saved : null);

    if (!sameSchool(entry, now.origin)) {
      await updateTransferOrigin({
        playerId,
        recruitmentId: entry.recruitmentId,
        origin: now.origin,
        actorUserId,
      });
      changed.push("origin school");
    }

    const [bio] = await db
      .select({
        firstName: playersTable.firstName,
        lastName: playersTable.lastName,
        suffix: playersTable.suffix,
        hometownCity: playersTable.hometownCity,
        hometownState: playersTable.hometownState,
        highSchoolId: playersTable.highSchoolId,
        highSchoolName: playersTable.highSchoolName,
        hsGradYear: playersTable.hsGradYear,
      })
      .from(playersTable)
      .where(eq(playersTable.id, playerId));
    if (!bio) refuse("Player not found");
    const highSchoolName = merged(
      after.highSchool,
      before.highSchool,
      bio.highSchoolName,
    );
    const nextBio = {
      firstName: after.firstName,
      lastName: after.lastName,
      suffix: merged(after.suffix, before.suffix, bio.suffix),
      hometownCity: merged(
        after.hometownCity,
        before.hometownCity,
        bio.hometownCity,
      ),
      hometownState: merged(
        after.hometownState,
        before.hometownState,
        bio.hometownState,
      ),
      highSchoolId:
        highSchoolName === bio.highSchoolName ? bio.highSchoolId : null,
      highSchoolName,
      hsGradYear: bio.hsGradYear,
    };
    if (differs(bio, nextBio)) {
      await updatePlayerBio({ ...nextBio, playerId, actorUserId });
      changed.push("bio");
    }

    const [attributes] = await db
      .select({
        position: playerSportsTable.position,
        heightIn: playerSportsTable.heightIn,
        weightLb: playerSportsTable.weightLb,
      })
      .from(playerSportsTable)
      .where(
        and(
          eq(playerSportsTable.playerId, playerId),
          eq(playerSportsTable.sportId, sportId),
        ),
      );
    if (attributes) {
      const next = {
        position: merged(after.position, before.position, attributes.position),
        heightIn: merged(after.heightIn, before.heightIn, attributes.heightIn),
        weightLb: merged(after.weightLb, before.weightLb, attributes.weightLb),
      };
      if (differs(attributes, next)) {
        await updatePlayerSport({
          playerId,
          sportId,
          attributes: next,
          actorUserId,
        });
        changed.push("position and size");
      }
    }

    const [details] = await db
      .select({
        classAtEntry: recruitmentsTable.classAtEntry,
        eligibilityYears: recruitmentsTable.eligibilityYears,
        isGradTransfer: recruitmentsTable.isGradTransfer,
        originEnrollmentId: recruitmentsTable.originEnrollmentId,
        originStartYear: playerEnrollmentsTable.startYear,
      })
      .from(recruitmentsTable)
      .leftJoin(
        playerEnrollmentsTable,
        eq(playerEnrollmentsTable.id, recruitmentsTable.originEnrollmentId),
      )
      .where(eq(recruitmentsTable.id, entry.recruitmentId));
    if (!details) refuse("Their portal entry is gone");
    const savedDetails = {
      classAtEntry: details.classAtEntry as PlayerClassCode | null,
      eligibilityYears: details.eligibilityYears,
      isGradTransfer: details.isGradTransfer,
    };
    const nextDetails = {
      classAtEntry: merged(
        after.classAtEntry,
        before.classAtEntry,
        savedDetails.classAtEntry,
      ),
      eligibilityYears: merged(
        after.eligibilityYears,
        before.eligibilityYears,
        savedDetails.eligibilityYears,
      ),
      isGradTransfer:
        after.isGradTransfer ||
        (before.isGradTransfer ? false : savedDetails.isGradTransfer),
    };
    if (differs(savedDetails, nextDetails)) {
      await updateRecruitmentDetails({
        ...nextDetails,
        playerId,
        recruitmentId: entry.recruitmentId,
        actorUserId,
      });
      changed.push("class and eligibility");
    }
    if (
      after.originStartYear &&
      details.originEnrollmentId !== null &&
      after.originStartYear !== details.originStartYear
    ) {
      await updateEnrollmentStartYear({
        playerId,
        enrollmentId: details.originEnrollmentId,
        startYear: after.originStartYear,
        actorUserId,
      });
      changed.push("first season");
    }

    if (await updateEspnId(playerId, before.espnId, after.espnId)) {
      changed.push("ESPN id");
    }
    if (await updateMoves(entry.recruitmentId, before, after, was, now)) {
      changed.push("moves");
    }

    const past =
      after.pastTransfers.length > 0
        ? await importPast(after, { playerId, sportId, origin: now.origin })
        : [];
    if (past.some((each) => each.outcome === "recorded")) {
      changed.push("earlier transfers");
    }
    return { changed, past };
  }

  /** True when the player's ESPN id changed. */
  async function updateEspnId(
    playerId: number,
    before: string | null | undefined,
    after: string | null | undefined,
  ) {
    if (!before && !after) return false;
    const ids = await db
      .select({
        id: playerExternalIdsTable.id,
        playerId: playerExternalIdsTable.playerId,
        externalId: playerExternalIdsTable.externalId,
      })
      .from(playerExternalIdsTable)
      .where(
        and(
          eq(playerExternalIdsTable.provider, "espn"),
          or(
            eq(playerExternalIdsTable.playerId, playerId),
            after ? eq(playerExternalIdsTable.externalId, after) : undefined,
          ),
        ),
      );
    const own = ids.find((each) => each.playerId === playerId);
    if ((own?.externalId ?? null) === (after ?? null)) return false;
    const owner = ids.find((each) => each.playerId !== playerId);
    if (owner) {
      refuse(
        `Player ${owner.playerId} already has ESPN id ${after}. If they're the same person, merge them`,
      );
    }
    // Only the id this sheet gave them is replaced; any other is refused below.
    if (own && own.externalId === before) {
      await removePlayerExternalId({ playerId, id: own.id, actorUserId });
      if (!after) return true;
    }
    if (!after) return false;
    await addPlayerExternalId({
      playerId,
      provider: "espn",
      externalId: after,
      actorUserId,
    });
    return true;
  }

  /**
   * Swap the moves an edit changed. Moves are kept up to the first one that
   * differs; it and the sheet's later ones are undone and recorded again, so
   * they stay in order even when they share a day. Moves that never came from
   * the sheet (an offer added since) are left alone.
   */
  async function updateMoves(
    recruitmentId: number,
    before: PortalImportRow,
    after: PortalImportRow,
    was: { events: PendingEvent[] },
    now: { events: PendingEvent[] },
  ) {
    const opening = (row: PortalImportRow) => ({
      type: row.status,
      occurredAt: row.enteredAt,
      school: null,
    });
    const old = [opening(before), ...was.events];
    const next = [opening(after), ...now.events];
    const same = (
      a: (typeof old)[number] | undefined,
      b: (typeof old)[number] | undefined,
    ) =>
      a !== undefined &&
      b !== undefined &&
      a.type === b.type &&
      (a.type === "enrolled" ||
        a.occurredAt.getTime() === b.occurredAt.getTime()) &&
      JSON.stringify(a.school) === JSON.stringify(b.school);
    let kept = 0;
    while (same(old[kept], next[kept])) kept++;
    if (kept === old.length && kept === next.length) return false;

    const live = await liveEvents(recruitmentId);
    const undone = new Set<number>();
    for (const [index, event] of old.entries()) {
      if (index < kept) continue;
      const match = live.find(
        (row) =>
          !undone.has(row.id) &&
          row.type === event.type &&
          // The opening is the only one of its type, whatever day it has.
          (index === 0 || isOnFile(row, event)),
      );
      if (match) undone.add(match.id);
    }
    const add = next
      .slice(kept)
      .filter(
        (event) =>
          !live.some((row) => !undone.has(row.id) && isOnFile(row, event)),
      );
    if (undone.size === 0 && add.length === 0) return false;
    await replaceRecruitmentEvents({
      recruitmentId,
      voidEventIds: [...undone],
      add: add.map((event) => ({
        ...event,
        sourceType: after.sourceType ?? null,
        sourceUrl: after.sourceUrl ?? null,
        sourceNote: after.sourceNote ?? null,
      })),
      reason: "Corrected after import.",
      actorUserId,
    });
    return true;
  }

  return { importEntry, importPast, updateImported };
}

function errorText(error: unknown) {
  if (error instanceof PortalWriteError) return error.message;
  return error instanceof Error ? error.message : String(error);
}

function issueText(error: ZodError) {
  const issue = error.issues[0];
  return `${issue?.path.join(".") || "Row"}: ${issue?.message ?? "invalid"}`;
}

function rowName(value: unknown) {
  const row = (value ?? {}) as Record<string, unknown>;
  const name = [row.firstName, row.lastName, row.suffix]
    .filter((part) => typeof part === "string" && part.trim())
    .join(" ");
  return name || "(no name)";
}

/**
 * Check, then preview or apply, a batch of rows in order, one at a time:
 * every write shares the publish lock with the rest of admin, and a row's
 * failure doesn't stop the batch. `firstLine` numbers the results by their
 * place in the file.
 */
export async function importPortalRows(
  rows: unknown[],
  options: PortalImportOptions & { firstLine?: number },
): Promise<PortalImportResult[]> {
  const run = importer(options);
  const results: PortalImportResult[] = [];
  for (const [index, value] of rows.entries()) {
    const line = (options.firstLine ?? 1) + index;
    const name = rowName(value);
    const parsed = portalImportRowSchema.safeParse(value);
    if (!parsed.success) {
      results.push({
        line,
        name,
        outcome: "skipped",
        note: issueText(parsed.error),
        past: [],
      });
      continue;
    }
    const row = parsed.data;
    try {
      const entry = await run.importEntry(row);
      const past =
        entry.outcome !== "skipped" && row.pastTransfers.length > 0
          ? await run.importPast(row, entry)
          : [];
      results.push({
        line,
        name,
        outcome: entry.outcome,
        note: entry.note,
        ...(entry.playerId ? { playerId: entry.playerId } : {}),
        past,
      });
    } catch (error) {
      results.push({
        line,
        name,
        outcome: "failed",
        note: errorText(error),
        past: [],
      });
    }
  }
  return results;
}

/**
 * Save an edit to one imported row: `before` as it was imported, `after` as
 * it is now. Bad input comes back as `skipped`, a refused write as `failed`;
 * parts saved before a refusal stay, and saving again finishes the rest.
 */
export async function updateImportedPortalRow(
  input: { playerId: number; line: number; before: unknown; after: unknown },
  options: Omit<PortalImportOptions, "apply">,
): Promise<PortalImportResult> {
  const base = {
    line: input.line,
    name: rowName(input.after),
    playerId: input.playerId,
    past: [],
  };
  const before = portalImportRowSchema.safeParse(input.before);
  const after = portalImportRowSchema.safeParse(input.after);
  if (!before.success || !after.success) {
    const error = after.error ?? before.error;
    return {
      ...base,
      outcome: "skipped",
      note: error ? issueText(error) : "invalid",
    };
  }
  try {
    const { changed, past } = await importer({
      ...options,
      apply: true,
    }).updateImported(input.playerId, before.data, after.data);
    return {
      ...base,
      outcome: changed.length > 0 ? "updated" : "unchanged",
      note: changed.length > 0 ? `Saved ${changed.join(", ")}` : "No changes",
      past,
    };
  } catch (error) {
    return { ...base, outcome: "failed", note: errorText(error) };
  }
}
