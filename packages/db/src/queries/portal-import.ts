import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { primaryDb as db } from "../client";
import { isValidPosition } from "../portal/constants";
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
import { addPlayerExternalId } from "./player-external-ids";
import { PortalWriteError } from "./players";
import {
  addPastEnrollment,
  createPortalPlayer,
  listPortalSports,
  searchPortalSchools,
} from "./portal-admin";
import {
  openRecruitment,
  recordPastTransfer,
  recordRecruitmentEvents,
  stageEnteredRecruitment,
} from "./recruitments";

/*
 * Import portal players in bulk, through the same writes admin makes one at a
 * time: every player is marked pending and goes live at the next push. A
 * preview (`apply: false`) does every lookup and writes nothing.
 *
 * Safe to run twice. A row matches an existing player by ESPN id, else by
 * exact name; a name-only match must also share the origin school. A matching
 * entry (same sport, cycle, kind) is reused, and only moves it lacks are
 * added. A name that matches a player we can't tie to the row is skipped as a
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

  /** The row's moves the entry doesn't have yet (same type, school and day; enrolled: any day). */
  async function newEvents(recruitmentId: number, events: PendingEvent[]) {
    const stored = await db
      .select({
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
      );
    return events.filter(
      (event) =>
        !stored.some(
          (row) =>
            row.type === event.type &&
            // Enrolled has no day of its own: one at the school is enough.
            (event.type === "enrolled" ||
              dayOf(row.occurredAt) === dayOf(event.occurredAt)) &&
            (event.school === null
              ? row.schoolId === null && row.schoolName === null
              : sameSchool(row, event.school)),
        ),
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

  /** The row's own entry: the player, opened or created, and their moves. */
  async function importEntry(row: PortalImportRow): Promise<{
    outcome: PortalImportOutcome;
    note: string;
    playerId?: number;
    sportId?: string;
    origin?: ResolvedSchool;
  }> {
    const sport = await sportFor(row.sport);
    if (!sport) {
      return {
        outcome: "skipped",
        note: `"${row.sport}" isn't a portal sport`,
      };
    }
    if (row.position && !isValidPosition(sport.slug, row.position)) {
      return {
        outcome: "skipped",
        note: `${row.position} isn't a ${sport.slug} position`,
      };
    }
    const origin = await resolveSchool(row.origin);
    if (typeof origin === "string") {
      return { outcome: "skipped", note: `Origin school: ${origin}` };
    }

    const announced = row.status === "announced";
    const events: PendingEvent[] = [];
    for (const event of [...row.events].sort(
      (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime(),
    )) {
      const school = event.school ? await resolveSchool(event.school) : null;
      if (typeof school === "string") {
        return { outcome: "skipped", note: `${event.type}: ${school}` };
      }
      events.push({ type: event.type, occurredAt: event.occurredAt, school });
    }
    if (announced && events.length > 0) {
      return {
        outcome: "skipped",
        note: "An announced player can't have moves yet: clear status or the moves",
      };
    }
    if (events.some((event) => event.occurredAt < row.enteredAt)) {
      return { outcome: "skipped", note: "A move is dated before entered_at" };
    }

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

  /** The row's earlier transfers, once its player exists. */
  async function importPast(
    row: PortalImportRow,
    player: { playerId?: number; sportId?: string; origin?: ResolvedSchool },
  ): Promise<PortalImportResult["past"]> {
    const results: PortalImportResult["past"] = [];
    for (const past of row.pastTransfers) {
      const label = `${await schoolLabel(past.from)} → ${past.to ? await schoolLabel(past.to) : "origin"}`;
      const done = (outcome: PortalImportPastOutcome, note: string) =>
        results.push({ outcome, note: `${label}: ${note}` });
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
      if (!player.playerId || !player.sportId || !player.origin) {
        // A preview of a new player: nothing to look up yet.
        done(
          apply ? "skipped" : "recorded",
          apply ? "player not found" : "with the new player",
        );
        continue;
      }
      try {
        const from = await resolveSchool(past.from);
        const to = past.to ? await resolveSchool(past.to) : player.origin;
        if (typeof from === "string" || typeof to === "string") {
          done("skipped", typeof from === "string" ? from : (to as string));
          continue;
        }
        const career = await careerOf(player.playerId, player.sportId);
        const toStint = career.find((stint) => sameSchool(stint, to));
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
          if (!apply) {
            done(
              "recorded",
              schoolOnly
                ? "adds the school; no transfer without past_entered_at"
                : `adds the school, then the ${toStint.startYear} transfer`,
            );
            continue;
          }
          await addPastEnrollment({
            playerId: player.playerId,
            sportId: player.sportId,
            schoolId: "schoolId" in from ? from.schoolId : null,
            schoolName: "schoolName" in from ? from.schoolName : null,
            startYear: past.fromStartYear,
            endYear: past.fromEndYear ?? toStint.startYear - 1,
            actorUserId,
          });
        }
        if (!past.enteredAt) {
          done(
            inCareer ? "unchanged" : "recorded",
            inCareer
              ? "already in their career"
              : "added the school; no transfer without past_entered_at",
          );
          continue;
        }
        if (!apply) {
          done("recorded", `the ${toStint.startYear} transfer`);
          continue;
        }
        const result = await recordPastTransfer({
          playerId: player.playerId,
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
        done("recorded", `the ${result.cycleYear} transfer`);
      } catch (error) {
        done("failed", errorText(error));
      }
    }
    return results;
  }

  return { importEntry, importPast };
}

function errorText(error: unknown) {
  if (error instanceof PortalWriteError) return error.message;
  return error instanceof Error ? error.message : String(error);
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
      const issue = parsed.error.issues[0];
      results.push({
        line,
        name,
        outcome: "skipped",
        note: `${issue?.path.join(".") || "Row"}: ${issue?.message ?? "invalid"}`,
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
