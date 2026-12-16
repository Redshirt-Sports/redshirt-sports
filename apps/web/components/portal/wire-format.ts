import {
  EMPTY_WIRE_QUERY,
  type PortalWireData,
  type PortalWirePage,
  type PublishedWireRow,
  WIRE_ELIGIBILITY_RANGE,
  WIRE_SORT_VALUES,
  WIRE_STATUS_TAB_VALUES,
  type WireCounts,
  type WireEligibilityCounts,
  type WireQuery,
  type WireSchool,
  type WireSchoolOption,
  type WireSort,
  type WireStatusTab,
  wireSchoolKey,
} from "@redshirt-sports/db/portal";

export type {
  WireCounts,
  WireEligibilityCounts,
  WireSchoolOption,
  WireStatusTab,
};

// ---------- Status ----------

/**
 * The status tabs. Committed covers signed and enrolled: all have a new
 * school. Announced is a player who said they'll enter before the window
 * opened: not in the portal yet.
 */
export const WIRE_STATUS_TABS = [
  { value: "", label: "All" },
  { value: "announced", label: "Announced" },
  { value: "entered", label: "Entered" },
  { value: "committed", label: "Committed" },
  { value: "withdrawn", label: "Withdrawn" },
] as const;

export function statusTab(
  status: PublishedWireRow["status"],
): Exclude<WireStatusTab, ""> {
  if (
    status === "announced" ||
    status === "entered" ||
    status === "withdrawn"
  ) {
    return status;
  }
  return "committed";
}

/** Where a player stands now. */
export const WIRE_STATUS_LABELS: Record<PublishedWireRow["status"], string> = {
  announced: "Announced",
  entered: "Entered",
  committed: "Committed",
  signed: "Signed",
  enrolled: "Enrolled",
  withdrawn: "Withdrawn",
};

/** Status pills: amber announced, green entered, blue headed somewhere, gray withdrawn. */
export const WIRE_STATUS_CLASSES: Record<PublishedWireRow["status"], string> = {
  announced:
    "border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-400",
  entered: "border-up/25 bg-up/12 text-up",
  committed: "border-new/25 bg-new/12 text-new",
  signed: "border-new/25 bg-new/12 text-new",
  enrolled: "border-new/25 bg-new/12 text-new",
  withdrawn: "border-border bg-muted text-muted-foreground",
};

// ---------- Trackers ----------

/** The two trackers: the transfer portal, and high school recruiting. */
export type TrackerKind = "transfer" | "high_school";

/** Each tracker's URL segment under `/college/<sport>/`. */
export const TRACKER_SEGMENTS: Record<TrackerKind, string> = {
  transfer: "transfer-portal",
  high_school: "recruiting",
};

export interface TrackerCopy {
  /** "Transfer Portal", "Recruiting": the breadcrumb and the h1's second line. */
  name: string;
  /** Status words where they differ from the portal's. */
  statusLabels: Record<PublishedWireRow["status"], string>;
  /** The scoreboard's tallies. */
  tallies: { all: string; entered: string };
  /** What a row's school chain is headed: "Last → New". */
  chainHead: string;
  /** Grad transfers, college classes: transfer-only filters. */
  transferFilters: boolean;
  empty: string;
  footnote: string;
}

export const TRACKER_COPY: Record<TrackerKind, TrackerCopy> = {
  transfer: {
    name: "Transfer Portal",
    statusLabels: WIRE_STATUS_LABELS,
    tallies: { all: "Entered", entered: "Still in portal" },
    chainHead: "Last → New",
    transferFilters: true,
    empty: "No one has entered the portal yet this cycle.",
    footnote:
      "Maintained from Redshirt Sports reporting, not every portal entry.",
  },
  high_school: {
    name: "Recruiting",
    // A recruit isn't "entered" anywhere: until they commit, they're uncommitted.
    statusLabels: { ...WIRE_STATUS_LABELS, entered: "Uncommitted" },
    tallies: { all: "Recruits", entered: "Uncommitted" },
    chainHead: "Committed to",
    transferFilters: false,
    empty: "No recruits in this class yet.",
    footnote:
      "Maintained from Redshirt Sports reporting, not every recruit in the class.",
  },
};

/**
 * The status tabs with a tracker's words: "Uncommitted" for recruits, who
 * have no Announced tab (only a transfer can be staged).
 */
export function statusTabs(kind: TrackerKind) {
  const labels = TRACKER_COPY[kind].statusLabels;
  return WIRE_STATUS_TABS.filter(
    (tab) => kind === "transfer" || tab.value !== "announced",
  ).map((tab) => (tab.value ? { ...tab, label: labels[tab.value] } : tab));
}

// ---------- Formatting ----------

/** Short sport names for the headline and the sport picker. */
const SPORT_LABELS: Record<string, string> = {
  football: "Football",
  "mens-basketball": "Men's Basketball",
  "womens-basketball": "Women's Basketball",
};

export function portalSportLabel(sport: string) {
  return SPORT_LABELS[sport] ?? sport;
}

const longDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  // One zone on server and browser, so the date never shifts on hydration.
  timeZone: "America/New_York",
});
const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

/** "Oct 12, 2026" (or "Oct 12" when `short`). */
export function formatWireDate(iso: string, short = false) {
  return (short ? shortDate : longDate).format(new Date(iso));
}

/** 77 → 6'5". */
export function formatHeight(inches: number | undefined) {
  if (!inches) return null;
  return `${Math.floor(inches / 12)}'${inches % 12}"`;
}

/** `6'2" / 215`, `6'2"`, "215", or null. */
export function formatSize(
  row: Pick<PublishedWireRow, "heightIn" | "weightLb">,
) {
  const size = [
    formatHeight(row.heightIn),
    row.weightLb ? String(row.weightLb) : null,
  ].filter(Boolean);
  return size.length ? size.join(" / ") : null;
}

/** RS-JR → R-Jr, GR → Gr. */
export function formatClass(code: string | undefined) {
  if (!code) return null;
  const [first, second] = code.split("-");
  const word = (part: string) => part[0] + part.slice(1).toLowerCase();
  return second ? `R-${word(second)}` : word(first!);
}

export function playerName(
  row: Pick<PublishedWireRow, "firstName" | "lastName" | "suffix">,
) {
  return `${row.firstName} ${row.lastName}${row.suffix ? ` ${row.suffix}` : ""}`;
}

// ---------- Schools and levels ----------

export interface WireSchoolView {
  /** URL-safe: the school's slug, its id, or `name:<text>` for a school we don't have. */
  key: string;
  name: string;
  school: WireSchool | null;
}

/** A school from the wire's dictionary, or a free-text name we don't have a page for. */
export function schoolView(
  data: Pick<PortalWireData, "schools">,
  place: { schoolId?: string; schoolName?: string } | undefined,
): WireSchoolView | null {
  if (!place) return null;
  const school = place.schoolId ? (data.schools[place.schoolId] ?? null) : null;
  const key = wireSchoolKey(place, school);
  if (!key) return null;
  return {
    key,
    name: place.schoolId
      ? (school?.shortName ?? school?.name ?? "Unknown school")
      : // No id: the key is the typed name, so there is one.
        place.schoolName!,
    school,
  };
}

/** "Missoula, MT", or "" when neither part is known. */
export const placeName = (city?: string, state?: string) =>
  [city, state].filter(Boolean).join(", ");

type OriginFields = Pick<
  PublishedWireRow,
  | "highSchoolName"
  | "highSchoolCity"
  | "highSchoolState"
  | "hometownCity"
  | "hometownState"
>;

/**
 * Where the high school is: its own town, or the hometown when the list
 * doesn't say (most players stay home for high school).
 */
export function highSchoolTown(row: OriginFields) {
  return (
    placeName(row.highSchoolCity, row.highSchoolState) ||
    placeName(row.hometownCity, row.hometownState)
  );
}

/**
 * "Sentinel (Missoula, MT)", "Missoula, MT", "Sentinel", or null. A player who
 * grew up somewhere other than where the high school is reads as their
 * hometown alone: "Mt. Lebanon (Lotzwil, Switzerland)" would put the school
 * in the wrong country.
 */
export function playerOrigin(row: OriginFields) {
  const home = placeName(row.hometownCity, row.hometownState);
  const school = placeName(row.highSchoolCity, row.highSchoolState);
  if (home && school && home.toLowerCase() !== school.toLowerCase()) {
    return home;
  }
  const town = highSchoolTown(row);
  if (row.highSchoolName && town) return `${row.highSchoolName} (${town})`;
  return row.highSchoolName ?? (town || null);
}

export interface WireLevelOption {
  slug: string;
  name: string;
  /** A subdivision, shown under its division. */
  nested: boolean;
}

/**
 * Divisions with their subdivisions under them (NCAA DI → FBS, FCS), each
 * group sorted by name. A subdivision whose division isn't listed stands alone.
 */
export function levelOptions(
  levels: PortalWireData["levels"],
): WireLevelOption[] {
  const entries = Object.entries(levels).sort(([, a], [, b]) =>
    a.name.localeCompare(b.name),
  );
  const top = entries.filter(
    ([, level]) => !level.parentId || !levels[level.parentId],
  );
  return top.flatMap(([id, level]) => [
    { slug: level.slug, name: level.name, nested: false },
    ...entries
      .filter(([, child]) => child.parentId === id)
      .map(([, child]) => ({
        slug: child.slug,
        name: child.name,
        nested: true,
      })),
  ]);
}

/**
 * The school filter's choices: every school this cycle, or, with a level
 * picked, the ones that were at it.
 */
export function schoolOptionsAt(
  options: WireSchoolOption[],
  levels: PortalWireData["levels"],
  level: string,
): WireSchoolOption[] {
  if (!level) return options;
  const ids = new Set(
    Object.entries(levels)
      .filter(([, item]) => item.slug === level)
      .map(([id]) => id),
  );
  return options.filter((option) => option.levelIds.some((id) => ids.has(id)));
}

// ---------- Players ----------

/** A player's trip through this cycle's portal. */
export interface WirePlayer {
  recruitmentId: number;
  latest: PublishedWireRow;
  /** Every move, newest first. */
  moves: PublishedWireRow[];
}

/** Rows (newest first) grouped by player, most recently active player first. */
export function groupWirePlayers(rows: PublishedWireRow[]): WirePlayer[] {
  const players = new Map<number, WirePlayer>();
  for (const row of rows) {
    const player = players.get(row.recruitmentId);
    if (player) player.moves.push(row);
    else {
      players.set(row.recruitmentId, {
        recruitmentId: row.recruitmentId,
        latest: row,
        moves: [row],
      });
    }
  }
  return [...players.values()];
}

/**
 * Under the new school's tile: why it's there, if it needs saying. (A grad
 * transfer's cap sits by their name instead.)
 */
export function chainCaption(row: PublishedWireRow) {
  if (row.status === "withdrawn") return "Returning";
  if (row.status === "signed") return "Signed";
  if (row.status === "enrolled") return "Enrolled";
  return null;
}

// ---------- Filters ----------

export const WIRE_SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name", label: "Name" },
] as const satisfies ReadonlyArray<{ value: WireSort; label: string }>;

/** What the tracker's filter bar holds: the query the server answers. */
export type WireFilters = WireQuery;

export const EMPTY_FILTERS: WireFilters = EMPTY_WIRE_QUERY;

type TextFilter = "q" | "level" | "school" | "playerClass";

/** URL query keys, so a filtered view can be shared. The JSON reads the same. */
const QUERY_KEYS: Record<TextFilter, string> = {
  q: "q",
  level: "division",
  school: "school",
  playerClass: "class",
};

const STATUS_VALUES = new Set<string>(WIRE_STATUS_TAB_VALUES);
const SORT_VALUES = new Set<string>(WIRE_SORT_VALUES);
/** A page past this is a crawler counting, not a reader. */
const MAX_PAGE = 2000;
/** More positions than this in a link is a script, not a fan. */
const MAX_POSITIONS = 8;

/** The (i) beside an eligibility name, as screen readers hear it. */
export const ELIGIBILITY_INFO_LABEL = "Where eligibility comes from";

/** Under the eligibility filter: where the numbers come from. */
export const ELIGIBILITY_NOTE =
  "As reported by players or in public reports. Not verified with the NCAA.";

/** The picker's one line: "All years", "1 yr", "2 yrs", "2, 5 yrs". */
export function eligibilitySummary(years: number[]) {
  if (!years.length) return "All years";
  return `${years.join(", ")} ${years.length === 1 && years[0] === 1 ? "yr" : "yrs"}`;
}

/**
 * The filter's choices: each year someone in the view reported, fewest first,
 * plus any picked year no one in the view has now (at 0), so a pick can
 * always be undone where it was made.
 */
export function eligibilityChoices(
  counts: WireEligibilityCounts,
  picked: number[],
) {
  const shown = new Set(counts.years.map((item) => item.years));
  return [
    ...counts.years,
    ...picked
      .filter((years) => !shown.has(years))
      .map((years) => ({ years, players: 0 })),
  ].sort((a, b) => a.years - b.years);
}

/** One player's own count, not a filter's bucket: "1 yr", "5 yrs". */
export function yearCount(years: number) {
  return `${years} ${years === 1 ? "yr" : "yrs"}`;
}

/** "1 yr left", "5 yrs left". */
export function yearsLeft(years: number) {
  return `${yearCount(years)} left`;
}

export function filtersFromSearch(
  search: string | URLSearchParams,
): WireFilters {
  const params = new URLSearchParams(search);
  const filters = { ...EMPTY_FILTERS };
  for (const [key, query] of Object.entries(QUERY_KEYS)) {
    filters[key as TextFilter] = params.get(query)?.slice(0, 120) ?? "";
  }
  // `pos=QB&pos=WR`, sorted, so one set of picks is one cached view.
  filters.position = [
    ...new Set(params.getAll("pos").map((code) => code.slice(0, 8))),
  ]
    .filter(Boolean)
    .sort()
    .slice(0, MAX_POSITIONS);
  const status = params.get("status") ?? "";
  if (STATUS_VALUES.has(status)) filters.status = status as WireStatusTab;
  const sort = params.get("sort") ?? "";
  if (SORT_VALUES.has(sort)) filters.sort = sort as WireSort;
  const page = Number(params.get("page"));
  if (Number.isSafeInteger(page) && page > 1) {
    filters.page = Math.min(page, MAX_PAGE);
  }
  filters.gradTransfer = params.get("grad") === "1";
  // `elig=2&elig=3`, sorted and once each, like positions.
  filters.eligibility = [
    ...new Set(params.getAll("elig").filter(Boolean).map(Number)),
  ]
    .filter(
      (years) =>
        Number.isInteger(years) &&
        years >= WIRE_ELIGIBILITY_RANGE.min &&
        years <= WIRE_ELIGIBILITY_RANGE.max,
    )
    .sort((a, b) => a - b);
  return filters;
}

export function filtersToSearch(filters: WireFilters) {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  for (const [key, query] of Object.entries(QUERY_KEYS)) {
    const value = filters[key as TextFilter];
    if (value) params.set(query, value);
  }
  for (const code of filters.position) params.append("pos", code);
  if (filters.gradTransfer) params.set("grad", "1");
  for (const years of filters.eligibility) {
    params.append("elig", String(years));
  }
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  if (filters.page > 1) params.set("page", String(filters.page));
  const search = params.toString();
  return search ? `?${search}` : "";
}

/** Filters that narrow the list (sort and page don't). */
export function activeFilterCount(filters: WireFilters) {
  return [
    filters.q,
    filters.status,
    filters.position.length,
    filters.level,
    filters.school,
    filters.playerClass,
    filters.gradTransfer,
    filters.eligibility.length,
  ].filter(Boolean).length;
}

/** 7 of 9 → "78%"; one decimal under 10%; nothing of nothing → "0%". */
export function share(part: number, whole: number) {
  if (whole === 0) return "0%";
  const percent = (part / whole) * 100;
  return `${percent < 10 && percent > 0 ? percent.toFixed(1) : Math.round(percent)}%`;
}

/**
 * `current` with the next page's players added under it. A player already
 * showing is left where it is: players published since the first page push
 * the rest down, so the next page starts with some already loaded. Counts
 * and the total come from the newer page.
 */
export function appendWirePage(
  current: PortalWirePage,
  next: PortalWirePage,
): PortalWirePage {
  const shown = new Set(current.rows.map((row) => row.recruitmentId));
  return {
    ...next,
    rows: [
      ...current.rows,
      ...next.rows.filter((row) => !shown.has(row.recruitmentId)),
    ],
    schools: { ...current.schools, ...next.schools },
    levels: { ...current.levels, ...next.levels },
    conferences: { ...current.conferences, ...next.conferences },
  };
}

/** Football's positions by side of the ball, in the filter's order. */
const FOOTBALL_SIDES: ReadonlyArray<[string, readonly string[]]> = [
  ["Offense", ["QB", "RB", "FB", "WR", "TE", "OL", "OT", "G", "C", "IOL"]],
  [
    "Defense",
    [
      "DL",
      "DE",
      "DT",
      "NT",
      "EDGE",
      "LB",
      "OLB",
      "ILB",
      "MLB",
      "DB",
      "CB",
      "S",
    ],
  ],
  ["Special teams & athletes", ["K", "P", "LS", "ATH"]],
];

export interface PositionGroup {
  /** Null for a sport too small to split. */
  label: string | null;
  positions: Array<{ code: string; label: string }>;
}

/**
 * A sport's positions for the filter, grouped where that helps. A football
 * position missing from the sides above lands in a last, unnamed group, so a
 * new one still shows.
 */
export function positionGroups(
  sport: string,
  positions: ReadonlyArray<{ code: string; label: string }>,
): PositionGroup[] {
  if (sport !== "football") return [{ label: null, positions: [...positions] }];
  const byCode = new Map(
    positions.map((position) => [position.code, position]),
  );
  const groups: PositionGroup[] = FOOTBALL_SIDES.map(([label, codes]) => ({
    label,
    positions: codes.flatMap((code) => byCode.get(code) ?? []),
  }));
  const placed = new Set(FOOTBALL_SIDES.flatMap(([, codes]) => codes));
  groups.push({
    label: null,
    positions: positions.filter((position) => !placed.has(position.code)),
  });
  return groups.filter((group) => group.positions.length > 0);
}
