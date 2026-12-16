import type { PublishedWireRow } from "./published";

/** A school as the wire shows it: name and a slim logo (no alt, caption, or preview). */
export interface WireSchool {
  name: string | null;
  shortName: string | null;
  abbreviation: string | null;
  slug: string | null;
  /** Sanity image fields `TeamMark` needs, or null for no logo. */
  image: unknown;
}

/** A division or subdivision (FBS, FCS, Mid-Major, Power Conferences). */
export interface WireLevel {
  name: string;
  slug: string;
  /** The division a subdivision belongs to (FBS → NCAA DI); null for a division. */
  parentId: string | null;
}

export interface WireConference {
  name: string | null;
  shortName: string | null;
}

/**
 * One sport's wire for one cycle: every published move, newest first, with
 * the schools, levels, and conferences they name. The page and
 * `/api/v1/college/[sport]/transfer-portal/[year]` both serve this.
 */
export interface PortalWireData {
  v: 1;
  sport: { slug: string; name: string };
  cycleYear: number;
  rows: PublishedWireRow[];
  schools: Record<string, WireSchool>;
  levels: Record<string, WireLevel>;
  conferences: Record<string, WireConference>;
}

/**
 * The cycle a date falls in: the season a player moving now would next play.
 * The football window opens in December, basketball's in March; both belong
 * to the following season from July on.
 */
export function currentCycleYear(now = new Date()) {
  return now.getUTCMonth() >= 6
    ? now.getUTCFullYear() + 1
    : now.getUTCFullYear();
}

/** The school, level, and conference ids a set of wire rows name. */
export function wireReferences(rows: PublishedWireRow[]) {
  const schools = new Set<string>();
  const levels = new Set<string>();
  const conferences = new Set<string>();
  for (const row of rows) {
    if (row.schoolId) schools.add(row.schoolId);
    for (const stop of row.path ?? []) {
      if (stop.schoolId) schools.add(stop.schoolId);
    }
    for (const place of [row.origin, row.destination]) {
      if (!place) continue;
      if (place.schoolId) schools.add(place.schoolId);
      if (place.divisionId) levels.add(place.divisionId);
      if (place.subdivisionId) levels.add(place.subdivisionId);
      if (place.conferenceId) conferences.add(place.conferenceId);
    }
  }
  return { schools, levels, conferences };
}

// ---------- One page of the tracker ----------

/** Players per page on the tracker, and per request to its JSON. */
export const WIRE_PAGE_SIZE = 50;

export const WIRE_SORT_VALUES = ["newest", "oldest", "name"] as const;
export type WireSort = (typeof WIRE_SORT_VALUES)[number];

/** The status tabs' values; "" is All. Signed and enrolled count as committed. */
export const WIRE_STATUS_TAB_VALUES = [
  "announced",
  "entered",
  "committed",
  "withdrawn",
] as const;
export type WireStatusTab = "" | (typeof WIRE_STATUS_TAB_VALUES)[number];

/**
 * The eligibility filter's choices, in years left. The ends are open: 1 takes
 * in anyone with a year or less, 4 anyone with four or more (a medical or
 * COVID year can make five).
 */
export const WIRE_ELIGIBILITY_YEARS = [1, 2, 3, 4] as const;

/** What a tracker view asks for: its filters, sort, and page. */
export interface WireQuery {
  /** Player or school name; every word must match. */
  q: string;
  status: WireStatusTab;
  /** Position codes; a player at any of them matches. */
  position: string[];
  /** A division or subdivision slug: the player's last or new team is at it. */
  level: string;
  /** A school key (`wireSchoolKey`): the player's last or new team. */
  school: string;
  playerClass: string;
  gradTransfer: boolean;
  /**
   * Reported years left (`WIRE_ELIGIBILITY_YEARS`); a player at any matches.
   * A player who hasn't said matches none.
   */
  eligibility: number[];
  sort: WireSort;
  page: number;
}

export const EMPTY_WIRE_QUERY: WireQuery = {
  q: "",
  status: "",
  position: [],
  level: "",
  school: "",
  playerClass: "",
  gradTransfer: false,
  eligibility: [],
  sort: "newest",
  page: 1,
};

/** How many players stand where, under every filter but status. */
export interface WireCounts {
  all: number;
  announced: number;
  entered: number;
  committed: number;
  withdrawn: number;
}

/**
 * How many players report each year of eligibility left, under every filter
 * but eligibility (status included), for the filter's chips.
 */
export interface WireEligibilityCounts {
  /** One per `WIRE_ELIGIBILITY_YEARS`: a year or less, 2, 3, four or more. */
  years: number[];
  /** Players who haven't reported it. */
  unknown: number;
}

/**
 * One page of a tracker: its players' rows (every move of each, newest
 * first) with the schools, levels, and conferences they name, and the counts
 * for the whole filtered list. `levels` is the sport's whole tree, for the
 * division filter.
 */
export interface PortalWirePage extends PortalWireData {
  counts: WireCounts;
  /** The transfer portal's only; null on recruiting. */
  eligibility: WireEligibilityCounts | null;
  /** Players matching the filters and the status tab. */
  total: number;
  /** The page served: the one asked for, or the last there is. */
  page: number;
  pageSize: number;
}

/**
 * A school's key in URLs and the school filter: its slug, its id, or
 * `name:<text>` for a school we don't have a page for.
 */
export function wireSchoolKey(
  place: { schoolId?: string | null; schoolName?: string | null },
  school: Pick<WireSchool, "slug"> | null | undefined,
) {
  if (place.schoolId) return school?.slug ?? place.schoolId;
  return place.schoolName ? `name:${place.schoolName}` : null;
}

/** A school players left or joined this cycle, for the school filter. */
export interface WireSchoolOption {
  key: string;
  name: string;
  school: WireSchool | null;
  /** Levels the school was at in these moves, so a division can narrow the list. */
  levelIds: string[];
}
