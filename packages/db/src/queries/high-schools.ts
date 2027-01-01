import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  type SQL,
  sql,
} from "drizzle-orm";

import { primaryDb as db } from "../client";
import type { HighSchoolDetails } from "../high-schools/details";
import { highSchoolNamesMatch } from "../portal/name-match";
import { US_STATE_NAMES } from "../portal/us-states";
import { highSchoolsTable, playersTable } from "../schema";
import {
  type DbTransaction,
  lockPlayer,
  markPlayerPending,
  PortalWriteError,
  writePlayerAudit,
} from "./players";

// The managed list of high schools. A player links to one by
// `players.high_school_id`, and reads take the school's name from this list.
// `players.high_school_name` is a copy every write here keeps in step, read
// only for a player with no link.

/** A player's high school name. The query must left join `highSchoolsTable`. */
export const playerHighSchoolName = sql<
  string | null
>`coalesce(${highSchoolsTable.name}, ${playersTable.highSchoolName})`;

export interface HighSchoolInput {
  name: string;
  city?: string | null;
  state?: string | null;
}

function clean(input: HighSchoolInput) {
  return {
    name: input.name.trim().replace(/\s+/g, " "),
    city: input.city?.trim() || null,
    state: input.state?.trim().toUpperCase() || null,
  };
}

function isUniqueViolation(error: unknown) {
  const own = (error as { code?: string })?.code;
  const cause = (error as { cause?: { code?: string } })?.cause?.code;
  return own === "23505" || cause === "23505";
}

const exists = (name: string) =>
  new PortalWriteError(
    "high_school_exists",
    `${name} is already on the list in that city and state.`,
  );

// Written out in full: Drizzle prints a column of the outer table as a bare
// name, which inside this subquery would mean players.id.
const playerCount = sql<number>`(
  select count(*)::int from public.players p
  where p.high_school_id = "high_schools"."id" and p.merged_into_id is null
)`.mapWith(Number);

const listColumns = {
  id: highSchoolsTable.id,
  name: highSchoolsTable.name,
  city: highSchoolsTable.city,
  state: highSchoolsTable.state,
  players: playerCount,
};

/** A search as typed, without LIKE's wildcards, and with single spaces. */
const stripLike = (text: string) =>
  text.replace(/[%_]/g, "").replace(/\s+/g, " ").trim();

/** "Central, TX" or "central tx" as a name and a state; null without a state. */
function splitState(needle: string) {
  if (!/[ ,][a-z]{2}$/i.test(needle)) return null;
  const state = needle.slice(-2).toUpperCase();
  const name = needle.slice(0, -3).trimEnd().replace(/,$/, "").trimEnd();
  return name && state in US_STATE_NAMES ? { name, state } : null;
}

/**
 * "High School", "HS", or as much of it as has been typed. It expects single
 * spaces: matching a run of them would be slow on a very long one.
 */
const HIGH_SCHOOL_ENDING =
  / (?:h\.? ?s\.?|high(?: s(?:c(?:h(?:o(?:ol?)?)?)?)?)?)$/i;
const SAINT = /(^|\s)(?:st\.?|saint)\s+/i;

/**
 * What a search looks for. Names on the list are written both ways ("Allen",
 * "Allen High School"; "St. Mary's", "Saint Mary's"), so a search drops the
 * ending and tries each spelling.
 */
function searchNames(needle: string) {
  const short = needle.replace(HIGH_SCHOOL_ENDING, "");
  const name = short.length >= 2 ? short : needle;
  return SAINT.test(name)
    ? ["St. ", "St ", "Saint "].map((saint) =>
        name.replace(SAINT, (_, before: string) => before + saint),
      )
    : [name];
}

const anyOf = (conditions: SQL[]) => sql`(${sql.join(conditions, sql` or `)})`;

const nameOrCity = (needle: string) =>
  anyOf(
    searchNames(needle).flatMap((name) => [
      sql`${highSchoolsTable.name} ilike ${`%${name}%`}`,
      sql`${highSchoolsTable.city} ilike ${`${name}%`}`,
    ]),
  );

const nameStarts = (needle: string) =>
  anyOf(
    searchNames(needle).map(
      (name) => sql`${highSchoolsTable.name} ilike ${`${name}%`}`,
    ),
  );

/** Every way the list might write a whole name, with and without its ending. */
const nameSpellings = (name: string) =>
  searchNames(name).flatMap((short) => [
    short,
    `${short} HS`,
    `${short} High School`,
  ]);

/** The whole name, when "High School" was typed after it: no more is coming. */
function wholeName(needle: string) {
  if (!HIGH_SCHOOL_ENDING.test(needle)) return null;
  return anyOf(
    nameSpellings(needle).map(
      (whole) => sql`${highSchoolsTable.name} ilike ${whole}`,
    ),
  );
}

/**
 * The list, by name. A query matches the name anywhere, or the city, and may
 * end in a state ("Central TX"). Names that start with it come first, then
 * schools that have players. "High School" at the end is optional.
 */
export function listHighSchools(
  input: { query?: string; limit?: number } = {},
) {
  const needle = stripLike(input.query ?? "");
  const select = db.select(listColumns).from(highSchoolsTable);
  if (!needle) {
    return select
      .orderBy(asc(highSchoolsTable.name), asc(highSchoolsTable.id))
      .limit(input.limit ?? 200);
  }
  const inState = splitState(needle);
  const stateMatch = inState
    ? sql`(${highSchoolsTable.state} = ${inState.state} and ${nameOrCity(inState.name)})`
    : null;
  const named = inState?.name ?? needle;
  const whole = wholeName(named);
  return (
    select
      // "Santa Fe" ends in no state, but "Mount La" could be the start of a name.
      .where(
        stateMatch
          ? sql`(${stateMatch} or ${nameOrCity(needle)})`
          : nameOrCity(needle),
      )
      .orderBy(
        ...(stateMatch ? [sql`${stateMatch} desc`] : []),
        ...(whole ? [sql`${whole} desc`] : []),
        sql`${nameStarts(named)} desc`,
        sql`exists (
          select 1 from public.players p
          where p.high_school_id = "high_schools"."id" and p.merged_into_id is null
        ) desc`,
        asc(highSchoolsTable.name),
        asc(highSchoolsTable.id),
      )
      .limit(input.limit ?? 200)
  );
}

/** The picker's suggestions: nothing until two characters are typed. */
export async function searchHighSchools(query: string, limit = 8) {
  if (stripLike(query).length < 2) {
    return [];
  }
  return listHighSchools({ query, limit });
}

export async function createHighSchool(input: HighSchoolInput) {
  const values = clean(input);
  try {
    const [row] = await db.insert(highSchoolsTable).values(values).returning({
      id: highSchoolsTable.id,
      name: highSchoolsTable.name,
      city: highSchoolsTable.city,
      state: highSchoolsTable.state,
    });
    return row!;
  } catch (error) {
    if (isUniqueViolation(error)) throw exists(values.name);
    throw error;
  }
}

/**
 * The high school a player write should link to. An id links that school and
 * copies its name. A name alone (an older form, a submission, an import) links
 * the school with that name, however it's written ("Allen HS" finds "Allen"),
 * in the player's town, then the only one in their state, then the only one
 * anywhere (a boarding school). Hundreds of schools share a name, so when it could be more than one it's added to the list in
 * the player's town, for an editor to merge. Neither means no high school.
 */
export async function resolveHighSchool(
  tx: DbTransaction,
  input: {
    highSchoolId?: number | null;
    highSchoolName?: string | null;
    city?: string | null;
    state?: string | null;
  },
): Promise<{ id: number; name: string } | null> {
  if (input.highSchoolId) {
    const [row] = await tx
      .select({ id: highSchoolsTable.id, name: highSchoolsTable.name })
      .from(highSchoolsTable)
      .where(eq(highSchoolsTable.id, input.highSchoolId));
    if (!row) {
      throw new PortalWriteError(
        "high_school_not_found",
        "That high school isn't on the list any more. Pick it again.",
      );
    }
    return row;
  }
  const name = input.highSchoolName?.trim().replace(/\s+/g, " ");
  if (!name) return null;
  const { city, state } = clean({ name, city: input.city, state: input.state });

  const sameState = sql<boolean>`lower(coalesce(${highSchoolsTable.state}, '')) = lower(${state ?? ""})`;
  const sameCity = sql<boolean>`lower(coalesce(${highSchoolsTable.city}, '')) = lower(${city ?? ""})`;
  const sameName = sql<boolean>`lower(${highSchoolsTable.name}) = lower(${name})`;
  const spellings = [...new Set([name, ...nameSpellings(name)])];
  const find = async () => {
    // Two in the state, or two in all, is enough to know it's not certain.
    const found = await tx
      .select({
        id: highSchoolsTable.id,
        name: highSchoolsTable.name,
        sameState,
        sameCity,
      })
      .from(highSchoolsTable)
      .where(
        sql`lower(${highSchoolsTable.name}) in (${sql.join(
          spellings.map((spelling) => sql`lower(${spelling})`),
          sql`, `,
        )})`,
      )
      .orderBy(
        sql`${sameState} desc`,
        sql`${sameCity} desc`,
        sql`${sameName} desc`,
        asc(highSchoolsTable.id),
      )
      .limit(2);
    const [best, next] = found;
    if (!best) return null;
    const certain =
      !next || (best.sameState && (best.sameCity || !next.sameState));
    return certain ? { id: best.id, name: best.name } : null;
  };

  const found = await find();
  if (found) return found;
  const [created] = await tx
    .insert(highSchoolsTable)
    .values({ name, city, state })
    .onConflictDoNothing()
    .returning({ id: highSchoolsTable.id, name: highSchoolsTable.name });
  if (created) return created;
  // Another save added it a moment ago.
  return find();
}

// ---------- Importing a list ----------

/** Every school's name and town, for matching a file against. */
export function listAllHighSchools() {
  return db
    .select({
      id: highSchoolsTable.id,
      name: highSchoolsTable.name,
      city: highSchoolsTable.city,
      state: highSchoolsTable.state,
    })
    .from(highSchoolsTable)
    .orderBy(asc(highSchoolsTable.id));
}

const INSERT_BATCH = 1000;

/** Add schools in one transaction, skipping any already listed. Returns how many were added. */
export async function addDirectorySchools(
  schools: (HighSchoolInput & { details?: HighSchoolDetails })[],
) {
  return db.transaction(async (tx) => {
    let added = 0;
    for (let i = 0; i < schools.length; i += INSERT_BATCH) {
      const result = await tx
        .insert(highSchoolsTable)
        .values(
          schools
            .slice(i, i + INSERT_BATCH)
            .map((school) => ({ ...school.details, ...clean(school) })),
        )
        .onConflictDoNothing();
      added += result.count;
    }
    return added;
  });
}

/** The `high_schools` columns that hold a school's details. */
const DETAIL_COLUMNS = [
  "mascot",
  "primary_color",
  "secondary_color",
  "address",
  "zip_code",
  "website",
  "socials",
  "abbreviation",
  "known_as",
  "state_association",
] as const;

/** Each blank detail of `hs`, taken from `v`. */
const fillBlanks = sql.raw(
  DETAIL_COLUMNS.map(
    (name) => `${name} = coalesce(hs.${name}, v.${name})`,
  ).join(", "),
);
/** Whether that would change anything. */
const hasBlanks = sql.raw(
  DETAIL_COLUMNS.map(
    (name) => `(hs.${name} is null and v.${name} is not null)`,
  ).join(" or "),
);

/**
 * Fill in details schools on the list don't have yet. What's there already is
 * never changed, and a school with nothing to fill isn't written. Returns how
 * many were filled in. Players aren't queued: a push carries none of this.
 */
export async function fillHighSchoolDetails(
  schools: { id: number; details: HighSchoolDetails }[],
) {
  return db.transaction(async (tx) => {
    let filled = 0;
    for (let i = 0; i < schools.length; i += INSERT_BATCH) {
      const rows = schools
        .slice(i, i + INSERT_BATCH)
        .map(({ id, details }) => ({
          id,
          mascot: details.mascot,
          primary_color: details.primaryColor,
          secondary_color: details.secondaryColor,
          address: details.address,
          zip_code: details.zipCode,
          website: details.website,
          socials: details.socials,
          abbreviation: details.abbreviation,
          known_as: details.knownAs,
          state_association: details.stateAssociation,
        }));
      const result = await tx.execute(sql`
        update public.high_schools hs
        set ${fillBlanks}, updated_at = now()
        from jsonb_populate_recordset(
          null::public.high_schools, ${JSON.stringify(rows)}::text::jsonb
        ) v
        where hs.id = v.id and (${hasBlanks})
      `);
      filled += result.count;
    }
    return filled;
  });
}

/**
 * Make searches fast right after an import, not whenever autovacuum gets to
 * it. New rows wait in a side list of the trigram indexes, and until a vacuum
 * files them Postgres scans the whole table instead.
 */
export async function vacuumHighSchools() {
  await db.execute(sql`vacuum (analyze) public.high_schools`);
}

/** Lock every active player at these schools, lowest id first so two writes can't deadlock. */
async function lockSchoolPlayers(
  tx: DbTransaction,
  highSchoolIds: number | readonly number[],
) {
  const ids =
    typeof highSchoolIds === "number" ? [highSchoolIds] : [...highSchoolIds];
  const players = await tx
    .select({
      id: playersTable.id,
      highSchoolName: playersTable.highSchoolName,
    })
    .from(playersTable)
    .where(
      and(
        inArray(playersTable.highSchoolId, ids),
        isNull(playersTable.mergedIntoId),
      ),
    )
    .orderBy(asc(playersTable.id));
  for (const player of players) await lockPlayer(tx, player.id);
  return players;
}

/**
 * Point players at a school's (new) name, and queue the change for the next
 * push. `townChanged`: queue them even when the name is the same.
 */
async function relinkPlayers(
  tx: DbTransaction,
  players: { id: number; highSchoolName: string | null }[],
  school: { id: number; name: string },
  actorUserId: string | null | undefined,
  townChanged: boolean,
) {
  for (const player of players) {
    await tx
      .update(playersTable)
      .set({ highSchoolId: school.id, highSchoolName: school.name })
      .where(eq(playersTable.id, player.id));
    if (player.highSchoolName === school.name) {
      if (townChanged) await markPlayerPending(tx, player.id);
      continue;
    }
    await writePlayerAudit(tx, {
      playerId: player.id,
      entity: "players",
      entityId: player.id,
      action: "update",
      before: { highSchoolName: player.highSchoolName },
      after: { highSchoolName: school.name },
      actorUserId,
    });
    await markPlayerPending(tx, player.id);
  }
}

/** Fix a school's name, city, or state. A new name reaches every player linked to it. */
export async function updateHighSchool(
  input: HighSchoolInput & { id: number; actorUserId?: string | null },
) {
  const values = clean(input);
  try {
    return await db.transaction(async (tx) => {
      const players = await lockSchoolPlayers(tx, input.id);
      const [before] = await tx
        .select({ city: highSchoolsTable.city, state: highSchoolsTable.state })
        .from(highSchoolsTable)
        .where(eq(highSchoolsTable.id, input.id))
        .for("update");
      const [school] = await tx
        .update(highSchoolsTable)
        .set({ ...values, updatedAt: sql`now()` })
        .where(eq(highSchoolsTable.id, input.id))
        .returning({
          id: highSchoolsTable.id,
          name: highSchoolsTable.name,
          city: highSchoolsTable.city,
          state: highSchoolsTable.state,
        });
      if (!school) {
        throw new PortalWriteError(
          "high_school_not_found",
          "That high school isn't on the list any more.",
        );
      }
      // Merged-away players keep the link but are never published.
      await tx
        .update(playersTable)
        .set({ highSchoolName: school.name })
        .where(eq(playersTable.highSchoolId, school.id));
      // The push carries the school's town, so a move queues its players too.
      const moved =
        before?.city !== school.city || before?.state !== school.state;
      await relinkPlayers(tx, players, school, input.actorUserId, moved);
      return { ...school, players: players.length };
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw exists(values.name);
    throw error;
  }
}

/**
 * Fold a duplicate into the school to keep: its players move over and take
 * the kept school's name and it gains any details it lacked, then the
 * duplicate is removed from the list.
 */
export async function mergeHighSchools(input: {
  fromId: number;
  intoId: number;
  actorUserId?: string | null;
}) {
  const merged = await mergeHighSchoolGroup({
    fromIds: [input.fromId],
    intoId: input.intoId,
    actorUserId: input.actorUserId,
  });
  return { id: merged.id, name: merged.name, moved: merged.moved };
}

/**
 * Fold several duplicates into the school to keep in one transaction: every
 * player at any of them moves over and takes the kept school's name, and the
 * duplicates come off the list. All or nothing.
 */
export async function mergeHighSchoolGroup(input: {
  fromIds: number[];
  intoId: number;
  actorUserId?: string | null;
}) {
  const fromIds = [...new Set(input.fromIds)];
  if (fromIds.length === 0 || fromIds.includes(input.intoId)) {
    throw new PortalWriteError(
      "high_school_merge_same",
      "Pick a different school to keep.",
    );
  }
  return db.transaction(async (tx) => {
    const players = await lockSchoolPlayers(tx, fromIds);
    // Lowest id first, so merges that share a school can't deadlock.
    const locked = await tx
      .select({ id: highSchoolsTable.id, name: highSchoolsTable.name })
      .from(highSchoolsTable)
      .where(inArray(highSchoolsTable.id, [input.intoId, ...fromIds]))
      .orderBy(asc(highSchoolsTable.id))
      .for("update");
    const into = locked.find((school) => school.id === input.intoId);
    if (!into || locked.length !== fromIds.length + 1) {
      throw new PortalWriteError(
        "high_school_not_found",
        "One of those high schools isn't on the list any more.",
      );
    }
    // They now carry the kept school's town on the push.
    await relinkPlayers(tx, players, into, input.actorUserId, true);
    // Merged-away players keep the link but are never published.
    await tx
      .update(playersTable)
      .set({ highSchoolId: into.id, highSchoolName: into.name })
      .where(inArray(playersTable.highSchoolId, fromIds));
    // One duplicate at a time: the kept school may need a bit from each.
    for (const fromId of fromIds) {
      await tx.execute(sql`
        update public.high_schools hs
        set ${fillBlanks}, updated_at = now()
        from public.high_schools v
        where hs.id = ${into.id} and v.id = ${fromId} and (${hasBlanks})
      `);
    }
    await tx
      .delete(highSchoolsTable)
      .where(inArray(highSchoolsTable.id, fromIds));
    return {
      id: into.id,
      name: into.name,
      moved: players.length,
      removed: fromIds.length,
    };
  });
}

// ---------- The High schools page ----------

export const HIGH_SCHOOL_SORTS = ["name", "players", "newest"] as const;
export type HighSchoolSort = (typeof HIGH_SCHOOL_SORTS)[number];

export const HIGH_SCHOOL_PLAYER_FILTERS = ["with", "without"] as const;
export type HighSchoolPlayerFilter =
  (typeof HIGH_SCHOOL_PLAYER_FILTERS)[number];

export interface HighSchoolPageFilters {
  /** Matches the name anywhere or the city from its start. */
  query?: string;
  /** Two-letter state, or "none" for schools with no state. */
  state?: string | null;
  /** Only schools that have active players, or only those with none. */
  players?: HighSchoolPlayerFilter | null;
  sort?: HighSchoolSort;
  /** 1-based. */
  page?: number;
  pageSize?: number;
}

/** Active (not merged-away) players per school, for joining onto the list. */
const schoolCounts = () =>
  db
    .select({
      highSchoolId: playersTable.highSchoolId,
      players: sql<number>`count(*)::int`.as("players"),
    })
    .from(playersTable)
    .where(
      and(
        isNotNull(playersTable.highSchoolId),
        isNull(playersTable.mergedIntoId),
      ),
    )
    .groupBy(playersTable.highSchoolId)
    .as("school_counts");

/**
 * One page of the list, filtered and sorted, with how many schools match in
 * all. Each school says how many active players link to it.
 */
export async function listHighSchoolsPage(filters: HighSchoolPageFilters = {}) {
  const pageSize = Math.min(Math.max(filters.pageSize ?? 50, 1), 200);
  const page = Math.max(filters.page ?? 1, 1);
  const needle = stripLike(filters.query ?? "");
  const counts = schoolCounts();
  const players = sql<number>`coalesce(${counts.players}, 0)`.mapWith(Number);

  const where: SQL[] = [];
  if (needle) {
    where.push(nameOrCity(needle));
  }
  if (filters.state === "none") {
    where.push(isNull(highSchoolsTable.state));
  } else if (filters.state) {
    where.push(eq(highSchoolsTable.state, filters.state.toUpperCase()));
  }
  if (filters.players === "with") where.push(sql`${counts.players} > 0`);
  if (filters.players === "without") where.push(isNull(counts.players));
  const condition = where.length > 0 ? and(...where) : undefined;

  const order: SQL[] = [];
  if (filters.sort === "players") order.push(desc(players));
  if (filters.sort === "newest") order.push(desc(highSchoolsTable.createdAt));
  if (needle && filters.sort !== "players" && filters.sort !== "newest") {
    order.push(sql`${nameStarts(needle)} desc`);
  }
  order.push(asc(highSchoolsTable.name), asc(highSchoolsTable.id));

  const [schools, [total]] = await Promise.all([
    db
      .select({
        id: highSchoolsTable.id,
        name: highSchoolsTable.name,
        city: highSchoolsTable.city,
        state: highSchoolsTable.state,
        players,
      })
      .from(highSchoolsTable)
      .leftJoin(counts, eq(counts.highSchoolId, highSchoolsTable.id))
      .where(condition)
      .orderBy(...order)
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({ count: sql<number>`count(*)::int`.mapWith(Number) })
      .from(highSchoolsTable)
      .leftJoin(counts, eq(counts.highSchoolId, highSchoolsTable.id))
      .where(condition),
  ]);
  return { schools, total: total?.count ?? 0, page, pageSize };
}

/** The states on the list, for the state filter, with how many schools each has. */
export function listHighSchoolStates() {
  return db
    .select({
      state: highSchoolsTable.state,
      schools: sql<number>`count(*)::int`.mapWith(Number),
    })
    .from(highSchoolsTable)
    .groupBy(highSchoolsTable.state)
    .orderBy(sql`${highSchoolsTable.state} asc nulls last`);
}

/** One school by id, for naming a filter. Null when it's gone. */
export async function getHighSchool(id: number) {
  const [school] = await db
    .select({
      id: highSchoolsTable.id,
      name: highSchoolsTable.name,
      city: highSchoolsTable.city,
      state: highSchoolsTable.state,
    })
    .from(highSchoolsTable)
    .where(eq(highSchoolsTable.id, id));
  return school ?? null;
}

// ---------- Duplicates ----------

/**
 * Name similarity for a pair to be judged at all. Loose on purpose:
 * `highSchoolNamesMatch` makes the call word by word.
 */
const SCHOOL_PAIR_PREFILTER = 0.4;

export interface HighSchoolDuplicateSchool {
  id: number;
  name: string;
  city: string | null;
  state: string | null;
  players: number;
}

export interface HighSchoolDuplicateGroup {
  /** Most players first: the likeliest school to keep. */
  schools: HighSchoolDuplicateSchool[];
  /** "same" when every name has the same telling words; "similar" when one is a typo apart. */
  match: "same" | "similar";
}

/**
 * Schools that look like the same school entered twice, in the same state
 * and city (a blank state or city matches any). The names must have the same
 * telling words, or differ by one word a typo apart (`highSchoolNamesMatch`):
 * "Brophy College Prep" and "Brophy College Preparatory" match, "McKinney"
 * and "McKinney Boyd" don't. Pairs are joined into groups, so a school
 * entered three ways is one group.
 */
export async function listHighSchoolDuplicates(
  input: { limit?: number } = {},
): Promise<HighSchoolDuplicateGroup[]> {
  // Similar names worth judging; the words decide. Schools are paired by town
  // first: with every US high school on the list, pairing by name first
  // compares each "Central High School" with all the others. Only a school
  // with no state or city needs the trigram index.
  const candidates = await db.execute<{
    a: number;
    b: number;
    a_name: string;
    b_name: string;
  }>(sql`
    select a.id as a, b.id as b, a.name as a_name, b.name as b_name
    from public.high_schools a
    join public.high_schools b
      on lower(b.state) = lower(a.state) and lower(b.city) = lower(a.city)
      and b.id > a.id
    where extensions.similarity(a.name, b.name) >= ${SCHOOL_PAIR_PREFILTER}
    union
    select least(a.id, b.id), greatest(a.id, b.id),
      case when a.id < b.id then a.name else b.name end,
      case when a.id < b.id then b.name else a.name end
    from public.high_schools a
    join public.high_schools b
      on b.name operator(extensions.%) a.name and b.id <> a.id
    where (a.state is null or a.city is null)
      and extensions.similarity(a.name, b.name) >= ${SCHOOL_PAIR_PREFILTER}
      and (a.state is null or b.state is null or lower(a.state) = lower(b.state))
      and (a.city is null or b.city is null or lower(a.city) = lower(b.city))
    limit 50000
  `);
  const pairs = candidates.filter(
    (pair) => highSchoolNamesMatch(pair.a_name, pair.b_name) !== null,
  );
  if (pairs.length === 0) return [];

  // Join the pairs into groups.
  const parent = new Map<number, number>();
  const find = (id: number): number => {
    const up = parent.get(id) ?? id;
    if (up === id) return id;
    const root = find(up);
    parent.set(id, root);
    return root;
  };
  const ids = new Set<number>();
  for (const pair of pairs) {
    // bigint ids come back as strings from a raw query.
    const a = Number(pair.a);
    const b = Number(pair.b);
    ids.add(a);
    ids.add(b);
    parent.set(find(a), find(b));
  }

  const counts = schoolCounts();
  const rows = await db
    .select({
      id: highSchoolsTable.id,
      name: highSchoolsTable.name,
      city: highSchoolsTable.city,
      state: highSchoolsTable.state,
      players: sql<number>`coalesce(${counts.players}, 0)`.mapWith(Number),
    })
    .from(highSchoolsTable)
    .leftJoin(counts, eq(counts.highSchoolId, highSchoolsTable.id))
    .where(inArray(highSchoolsTable.id, [...ids]));

  const groups = new Map<number, HighSchoolDuplicateSchool[]>();
  for (const row of rows) {
    const root = find(row.id);
    groups.set(root, [...(groups.get(root) ?? []), row]);
  }
  return [...groups.values()]
    .filter((schools) => schools.length > 1)
    .map((schools) => {
      const sorted = [...schools].sort(
        (a, b) =>
          b.players - a.players || a.name.localeCompare(b.name) || a.id - b.id,
      );
      const first = sorted[0]!.name;
      const allSame = sorted.every(
        (school) => highSchoolNamesMatch(first, school.name) === "same",
      );
      return {
        schools: sorted,
        match: allSame ? ("same" as const) : ("similar" as const),
      };
    })
    .sort(
      (a, b) =>
        (a.match === "same" ? 0 : 1) - (b.match === "same" ? 0 : 1) ||
        a.schools[0]!.name.localeCompare(b.schools[0]!.name),
    )
    .slice(0, input.limit ?? 200);
}
