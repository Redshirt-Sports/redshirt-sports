import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  not,
  or,
  type SQL,
  sql,
} from "drizzle-orm";

import { primaryDb as db } from "../client";
import {
  type PublishedWireRow,
  publishedWireRowSchema,
} from "../portal/published";
import {
  EMPTY_WIRE_QUERY,
  type PortalWirePage,
  WIRE_PAGE_SIZE,
  type WireConference,
  type WireCounts,
  type WireEligibilityCounts,
  type WireLevel,
  type WireQuery,
  type WireSchool,
  type WireSchoolOption,
  wireReferences,
  wireSchoolKey,
} from "../portal/wire";
import {
  conferenceSportSubdivisionsTable,
  conferencesTable,
  divisionsTable,
  publishedWirePlayersTable,
  schoolsTable,
  sportsTable,
} from "../schema";

// Public reads of the published wire. Only the push writes these tables.

/** The sport's id, as a subquery, so the wire filter never follows a join per row. */
const sportIdBySlug = (slug: string) =>
  db
    .select({ id: sportsTable.id })
    .from(sportsTable)
    .where(eq(sportsTable.slug, slug));

/** Cycles that have published moves, newest first. */
export async function listPublishedWireCycles(
  sportSlug: string,
  kind = "transfer",
): Promise<number[]> {
  const rows = await db
    .selectDistinct({ cycleYear: publishedWirePlayersTable.cycleYear })
    .from(publishedWirePlayersTable)
    .where(
      and(
        inArray(publishedWirePlayersTable.sportId, sportIdBySlug(sportSlug)),
        eq(publishedWirePlayersTable.kind, kind),
      ),
    )
    .orderBy(desc(publishedWirePlayersTable.cycleYear));
  return rows.map((row) => Number(row.cycleYear));
}

/**
 * A slim logo: the fields `processImageData` reads, without alt text,
 * caption, or a base64 preview that would ride along in every response.
 */
const slimImage = sql<unknown>`case when ${schoolsTable.image} ? 'asset' then
  jsonb_strip_nulls(jsonb_build_object(
    'asset', ${schoolsTable.image} -> 'asset',
    'width', ${schoolsTable.image} -> 'width',
    'height', ${schoolsTable.image} -> 'height',
    'crop', ${schoolsTable.image} -> 'crop',
    'hotspot', ${schoolsTable.image} -> 'hotspot'))
  end`;

const levelColumns = {
  id: divisionsTable.id,
  name: divisionsTable.name,
  slug: divisionsTable.slug,
  parentId: divisionsTable.parentDivisionId,
};

/**
 * Every level the division filter offers for a sport: the subdivisions its
 * conferences play in (FBS, FCS for football; Power, Mid-Major for
 * basketball), the levels the wire's rows name, and their parent divisions.
 * Built from the sport, not the rows, so FBS is offered before anyone from
 * an FBS school has moved.
 */
async function sportLevels(sportId: string, named: string[]) {
  const subdivisions = await db
    .selectDistinct({ id: conferenceSportSubdivisionsTable.subdivisionId })
    .from(conferenceSportSubdivisionsTable)
    .where(eq(conferenceSportSubdivisionsTable.sportId, sportId));
  const ids = [...new Set([...named, ...subdivisions.map((row) => row.id)])];
  if (ids.length === 0) return [];
  const rows = await levelsById(ids);
  const have = new Set(rows.map((row) => row.id));
  const parents = [
    ...new Set(
      rows
        .map((row) => row.parentId)
        .filter((id): id is string => Boolean(id) && !have.has(id as string)),
    ),
  ];
  if (parents.length > 0) {
    rows.push(...(await levelsById(parents)));
  }
  return rows.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
}

/** Names and slim logos for these schools, keyed by id. */
export async function schoolDictionary(
  ids: string[],
): Promise<Record<string, WireSchool>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select({
      id: schoolsTable.id,
      name: schoolsTable.name,
      shortName: schoolsTable.shortName,
      abbreviation: schoolsTable.abbreviation,
      slug: schoolsTable.slug,
      image: slimImage,
    })
    .from(schoolsTable)
    .where(inArray(schoolsTable.id, ids));
  return Object.fromEntries(
    rows.map(({ id, ...school }): [string, WireSchool] => [
      id,
      { ...school, image: school.image ?? null },
    ]),
  );
}

/** Conference names, keyed by id. */
export async function conferenceDictionary(
  ids: string[],
): Promise<Record<string, WireConference>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select({
      id: conferencesTable.id,
      name: conferencesTable.name,
      shortName: conferencesTable.shortName,
    })
    .from(conferencesTable)
    .where(inArray(conferencesTable.id, ids));
  return Object.fromEntries(
    rows.map(({ id, ...conference }): [string, WireConference] => [
      id,
      conference,
    ]),
  );
}

type LevelRow = Awaited<ReturnType<typeof levelsById>>[number];

/** These levels, by id. */
export function levelsById(ids: string[]) {
  return db
    .select(levelColumns)
    .from(divisionsTable)
    .where(inArray(divisionsTable.id, ids));
}

export function levelDictionary(rows: LevelRow[]): Record<string, WireLevel> {
  return Object.fromEntries(
    rows.map(({ id, name, slug, parentId }): [string, WireLevel] => [
      id,
      { name: name ?? slug ?? "", slug: slug ?? "", parentId },
    ]),
  );
}

/** The sport, or null for one that doesn't exist. */
async function sportBySlug(slug: string) {
  const [sport] = await db
    .select({
      id: sportsTable.id,
      slug: sportsTable.slug,
      name: sportsTable.name,
    })
    .from(sportsTable)
    .where(eq(sportsTable.slug, slug));
  return sport ?? null;
}

const players = publishedWirePlayersTable;

/**
 * Search words: lowercase, at most five, starting at a letter or number so
 * each can be matched where a word starts. Text with neither has no words.
 */
export function wireSearchWords(q: string) {
  return q
    .toLowerCase()
    .replace(/[%_\\]/g, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+/u, ""))
    .filter(Boolean)
    .slice(0, 5);
}

/** `search_text` with only what's in parentheses, or only what isn't. */
const insideParentheses = sql`regexp_replace(${players.searchText}, '(^|\\))[^(]*(\\(|$)', ' ', 'g')`;
const outsideParentheses = sql`regexp_replace(${players.searchText}, '\\([^)]*\\)', ' ', 'g')`;

/**
 * Every word starts a word of the player's or a school's name, so "Kansas"
 * isn't "Arkansas". A state in parentheses only tells two schools apart:
 * "Miami Ohio" finds Miami University (Ohio), but "South Dakota" alone
 * doesn't find Augustana University (South Dakota).
 */
function searchConditions(q: string): SQL[] {
  const patterns = wireSearchWords(q).map((word) =>
    word.replace(/[^\p{L}\p{N}]/gu, "\\$&"),
  );
  if (patterns.length === 0) return [];
  const starts = (text: SQL | typeof players.searchText, pattern: string) =>
    sql`${text} ~ ${`\\m${pattern}`}`;
  return [
    ...patterns.map((pattern) => starts(players.searchText, pattern)),
    or(
      not(and(...patterns.map((p) => starts(insideParentheses, p)))!),
      starts(outsideParentheses, patterns.join("\\s+")),
    )!,
  ];
}

/** A level slug's ids: a division, or a subdivision. */
const levelIdsBySlug = (slug: string) =>
  db
    .select({ id: divisionsTable.id })
    .from(divisionsTable)
    .where(eq(divisionsTable.slug, slug));

/** A school key's ids: its slug or its id (`wireSchoolKey`). */
const schoolIdsByKey = (key: string) =>
  db
    .select({ id: schoolsTable.id })
    .from(schoolsTable)
    .where(or(eq(schoolsTable.slug, key), eq(schoolsTable.id, key)));

/** Every filter but status, for one sport's cycle. */
function wireConditions(
  sportId: string,
  kind: string,
  cycleYear: number,
  query: WireQuery,
) {
  const conditions: SQL[] = [
    eq(players.sportId, sportId),
    eq(players.kind, kind),
    eq(players.cycleYear, cycleYear),
  ];
  if (query.position.length) {
    conditions.push(inArray(players.position, query.position));
  }
  if (query.playerClass) {
    conditions.push(eq(players.classAtEntry, query.playerClass));
  }
  if (query.gradTransfer) conditions.push(eq(players.isGradTransfer, true));
  if (query.eligibility.length) {
    conditions.push(inArray(players.eligibilityYears, query.eligibility));
  }
  if (query.level) {
    const ids = levelIdsBySlug(query.level);
    conditions.push(
      or(
        inArray(players.originDivisionId, ids),
        inArray(players.originSubdivisionId, ids),
        inArray(players.destinationDivisionId, ids),
        inArray(players.destinationSubdivisionId, ids),
      )!,
    );
  }
  if (query.school.startsWith("name:")) {
    const name = query.school.slice("name:".length);
    conditions.push(
      or(
        and(isNull(players.originSchoolId), eq(players.originSchoolName, name)),
        and(
          isNull(players.destinationSchoolId),
          eq(players.destinationSchoolName, name),
        ),
      )!,
    );
  } else if (query.school) {
    const ids = schoolIdsByKey(query.school);
    conditions.push(
      or(
        inArray(players.originSchoolId, ids),
        inArray(players.destinationSchoolId, ids),
      )!,
    );
  }
  conditions.push(...searchConditions(query.q));
  return conditions;
}

const SORTS = {
  newest: [desc(players.lastAt), desc(players.lastEventId)],
  oldest: [asc(players.lastAt), asc(players.lastEventId)],
  name: [
    asc(players.lastName),
    asc(players.firstName),
    asc(players.recruitmentId),
  ],
} satisfies Record<WireQuery["sort"], SQL[]>;

/** How many players stand under each status tab. */
async function wireCounts(conditions: SQL[]): Promise<WireCounts> {
  const rows = await db
    .select({
      tab: players.statusTab,
      count: sql<number>`count(*)::int`,
    })
    .from(players)
    .where(and(...conditions))
    .groupBy(players.statusTab);
  const counts: WireCounts = {
    all: 0,
    announced: 0,
    entered: 0,
    committed: 0,
    withdrawn: 0,
  };
  for (const { tab, count } of rows) {
    const value = Number(count);
    counts.all += value;
    if (tab in counts) counts[tab as Exclude<keyof WireCounts, "all">] += value;
  }
  return counts;
}

/**
 * Players per year left, fewest first, under `conditions` (every filter but
 * eligibility). At most eight rows back: 0 to 6, and unknown.
 */
async function wireEligibilityCounts(
  conditions: SQL[],
): Promise<WireEligibilityCounts> {
  const rows = await db
    .select({
      years: players.eligibilityYears,
      count: sql<number>`count(*)::int`,
    })
    .from(players)
    .where(and(...conditions))
    .groupBy(players.eligibilityYears)
    .orderBy(players.eligibilityYears);
  const counts: WireEligibilityCounts = { years: [], unknown: 0 };
  for (const { years, count } of rows) {
    if (years === null) counts.unknown = Number(count);
    else counts.years.push({ years, players: Number(count) });
  }
  return counts;
}

/**
 * Levels any player this cycle was at, so the division filter offers them
 * whatever page is showing.
 */
async function cycleLevelIds(sportId: string, kind: string, cycleYear: number) {
  const rows = await db.execute<{ id: string }>(sql`
    select distinct level.id
    from ${players} w
    cross join lateral (values
      (w.origin_division_id), (w.origin_subdivision_id),
      (w.destination_division_id), (w.destination_subdivision_id)) as level(id)
    where w.sport_id = ${sportId} and w.kind = ${kind}
      and w.cycle_year = ${cycleYear} and level.id is not null
  `);
  return rows.map((row) => row.id);
}

/**
 * One page of a sport's tracker for one cycle: the players matching `query`,
 * with every move of theirs, and the counts behind the status tabs. Counts
 * first, so a page past the end serves the last one. OFFSET paging: a cycle
 * is a few thousand players at most, and the tracker shows page numbers.
 * Returns null for a sport that doesn't exist.
 */
export async function getPublishedWirePage(
  sportSlug: string,
  cycleYear: number,
  kind = "transfer",
  query: WireQuery = EMPTY_WIRE_QUERY,
  pageSize = WIRE_PAGE_SIZE,
): Promise<PortalWirePage | null> {
  const sport = await sportBySlug(sportSlug);
  if (!sport) return null;

  const conditions = wireConditions(sport.id, kind, cycleYear, query);
  const statusCondition = query.status
    ? [eq(players.statusTab, query.status)]
    : [];
  const [counts, namedLevels, eligibility] = await Promise.all([
    wireCounts(conditions),
    cycleLevelIds(sport.id, kind, cycleYear),
    // Eligibility is a transfer's: every recruit has all of theirs.
    kind === "transfer"
      ? wireEligibilityCounts([
          ...wireConditions(sport.id, kind, cycleYear, {
            ...query,
            eligibility: [],
          }),
          ...statusCondition,
        ])
      : null,
  ]);
  const total = query.status ? counts[query.status] : counts.all;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(query.page) || 1), pages);

  const stored =
    total === 0
      ? []
      : await db
          .select({ rows: players.rows })
          .from(players)
          .where(and(...conditions, ...statusCondition))
          .orderBy(...SORTS[query.sort])
          .limit(pageSize)
          .offset((page - 1) * pageSize);

  const rows: PublishedWireRow[] = [];
  for (const { rows: moves } of stored) {
    for (const row of moves as unknown[]) {
      const parsed = publishedWireRowSchema.safeParse(row);
      // A row the site can't read is skipped, not fatal: the rest still shows.
      if (parsed.success) rows.push(parsed.data);
      else
        console.error("Skipping unreadable published wire row", parsed.error);
    }
  }

  const refs = wireReferences(rows);
  const [schools, levels, conferences] = await Promise.all([
    schoolDictionary([...refs.schools]),
    sportLevels(sport.id, [...new Set([...namedLevels, ...refs.levels])]),
    conferenceDictionary([...refs.conferences]),
  ]);

  return {
    v: 1,
    sport: { slug: sport.slug, name: sport.name },
    cycleYear,
    rows,
    schools,
    levels: levelDictionary(levels),
    conferences,
    counts,
    eligibility,
    total,
    page,
    pageSize,
  };
}

/**
 * Every school players left or joined in a sport's cycle, by name, for the
 * tracker's school filter, with the levels each was at in those moves.
 */
export async function listPublishedWireSchools(
  sportSlug: string,
  cycleYear: number,
  kind = "transfer",
): Promise<WireSchoolOption[]> {
  const sport = await sportBySlug(sportSlug);
  if (!sport) return [];
  const places = await db.execute<{
    school_id: string | null;
    school_name: string | null;
    level_ids: string[] | null;
  }>(sql`
    select p.school_id, p.school_name,
           array_remove(array_agg(distinct p.division_id)
             || array_agg(distinct p.subdivision_id), null) as level_ids
    from ${players} w
    cross join lateral (values
      (w.origin_school_id, w.origin_school_name,
       w.origin_division_id, w.origin_subdivision_id),
      (w.destination_school_id, w.destination_school_name,
       w.destination_division_id, w.destination_subdivision_id))
      as p(school_id, school_name, division_id, subdivision_id)
    where w.sport_id = ${sport.id} and w.kind = ${kind}
      and w.cycle_year = ${cycleYear}
      and (p.school_id is not null or p.school_name is not null)
    group by p.school_id, p.school_name
  `);
  const ids = [
    ...new Set(
      places
        .map((place) => place.school_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const schools = await schoolDictionary(ids);
  const options = new Map<string, WireSchoolOption>();
  for (const place of places) {
    const school = place.school_id ? (schools[place.school_id] ?? null) : null;
    const key = wireSchoolKey(
      { schoolId: place.school_id, schoolName: place.school_name },
      school,
    );
    if (!key) continue;
    const levelIds = place.level_ids ?? [];
    const known = options.get(key);
    if (known) {
      known.levelIds = [...new Set([...known.levelIds, ...levelIds])];
      continue;
    }
    options.set(key, {
      key,
      name: place.school_id
        ? (school?.shortName ?? school?.name ?? "Unknown school")
        : (place.school_name ?? ""),
      school,
      levelIds,
    });
  }
  return [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
}
