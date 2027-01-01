/**
 * The portal CSV import, the half that runs anywhere: read a CSV, map its
 * columns to rows, and the row shape the server checks. Admin reads the file
 * in the browser, so dates typed without a zone are read in the browser's.
 * `queries/portal-import.ts` matches and writes the rows.
 */
import { z } from "zod";

import {
  EVENT_SOURCE_TYPES,
  PLAYER_CLASS_CODES,
  RECRUITMENT_EVENT_TYPES,
} from "./constants";

/** Rows sent per request: well inside a server action's time limit. */
export const PORTAL_IMPORT_BATCH_SIZE = 25;

// ---------- CSV ----------

/**
 * RFC 4180 CSV: quoted fields may hold commas, quotes ("") and line breaks.
 * Accepts \n or \r\n and a leading byte-order mark (Excel adds one). Blank
 * lines are dropped.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const input = text.startsWith("﻿") ? text.slice(1) : text;
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"' && field === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ""));
}

// ---------- Columns ----------

/** The part of an earlier transfer's column names after its prefix. */
const PAST_FIELDS = [
  "from_school",
  "from_school_id",
  "from_start_year",
  "from_end_year",
  "to_school",
  "to_school_id",
  "entered_at",
  "committed_at",
  "signed_at",
  "class",
] as const;
type PastField = (typeof PAST_FIELDS)[number];

/**
 * One column prefix per earlier transfer, latest first: `past_from_school` is
 * the school before origin_school, `past_2_from_school` the one before that.
 */
export const PORTAL_IMPORT_PAST_PREFIXES = [
  "past_",
  "past_2_",
  "past_3_",
  "past_4_",
] as const;
export type PortalImportPastPrefix =
  (typeof PORTAL_IMPORT_PAST_PREFIXES)[number];

/** Every column the import reads but the repeats of `past_`, with what goes in it. */
export const PORTAL_IMPORT_COLUMNS = [
  ["sport", "football, mens-basketball or womens-basketball"],
  ["cycle_year", "The season they'd next play: 2027 for the Dec 2026 window"],
  ["first_name", "Required"],
  ["last_name", "Required"],
  ["suffix", "Jr., III, ..."],
  [
    "status",
    "entered (default) or announced (said they'll enter, not in yet). Type entered to move a player we have as announced into the portal; a blank won't",
  ],
  [
    "entered_at",
    "When they entered (or announced, for announced), your time: 2026-12-08 or 2026-12-08 14:30",
  ],
  ["origin_school", "The school they're leaving, as on our list"],
  ["origin_school_id", "Our id for it, when the name matches more than one"],
  ["origin_start_year", "First season there; a guess from class without it"],
  ["position", "QB, WR, PG, ..."],
  ["height", "Inches (74) or feet-inches (6-2)"],
  ["weight", "Pounds"],
  ["class", "FR, RS-FR, SO, RS-SO, JR, RS-JR, SR, RS-SR, GR"],
  ["eligibility_years", "Years left, 0-6"],
  ["grad_transfer", "yes for a graduate transfer"],
  ["hometown_city", ""],
  ["hometown_state", ""],
  ["high_school", ""],
  ["committed_school", "Where they committed, if they have"],
  ["committed_school_id", "Our id for it, when the name matches more than one"],
  ["committed_at", ""],
  ["signed_school", "Defaults to committed_school"],
  ["signed_school_id", "Our id for it, when the name matches more than one"],
  ["signed_at", ""],
  [
    "enrolled",
    "yes once they're on the roster of the school they signed with (no date: nobody reports one)",
  ],
  ["withdrew_at", "They withdrew from the portal"],
  [
    "past_from_school",
    "An earlier transfer: the school they left. For the one before it, repeat these columns as past_2_from_school and so on, up to past_4_",
  ],
  ["past_from_school_id", "Our id for it, when the name matches more than one"],
  [
    "past_from_start_year",
    "First season there, if it isn't in their career yet",
  ],
  [
    "past_from_end_year",
    "Last season there; defaults to the year before they moved",
  ],
  [
    "past_to_school",
    "Where they moved to; defaults to origin_school (past_2_ to past_from_school, and so on)",
  ],
  ["past_to_school_id", "Our id for it, when the name matches more than one"],
  [
    "past_entered_at",
    "When they entered then; blank adds the school to their career, no transfer",
  ],
  ["past_committed_at", ""],
  ["past_signed_at", ""],
  ["past_class", "Their class when they made that move"],
  ["source_type", EVENT_SOURCE_TYPES.join(", ")],
  ["source_url", "https:// link (private, never published)"],
  ["source_note", "Private note"],
  [
    "espn_id",
    "The number in their espn.com link: the surest match on re-imports",
  ],
  ["player_id", "Use this existing player"],
  ["new_player", "yes to create a new player even if the name matches one"],
] as const;

export type PortalImportColumn =
  | (typeof PORTAL_IMPORT_COLUMNS)[number][0]
  | `${PortalImportPastPrefix}${PastField}`;

/** Template columns: two earlier transfers; past_3_ and past_4_ are rarely needed. */
const TEMPLATE_COLUMNS: PortalImportColumn[] = PORTAL_IMPORT_COLUMNS.flatMap(
  ([name]): PortalImportColumn[] =>
    name === "past_class"
      ? [name, ...PAST_FIELDS.map((field) => `past_2_${field}` as const)]
      : [name],
);

const ALL_COLUMNS: PortalImportColumn[] = [
  ...new Set<PortalImportColumn>([
    ...PORTAL_IMPORT_COLUMNS.map(([name]) => name),
    ...PORTAL_IMPORT_PAST_PREFIXES.flatMap((prefix) =>
      PAST_FIELDS.map((field) => `${prefix}${field}` as const),
    ),
  ]),
];

/** One CSV line as typed, by column. Blank and absent columns are left out. */
export type PortalImportRecord = Partial<Record<PortalImportColumn, string>>;

/** The prefixes with anything typed, in order: one earlier transfer each. */
export function filledPastPrefixes(
  get: (column: PortalImportColumn) => string,
): PortalImportPastPrefix[] {
  return PORTAL_IMPORT_PAST_PREFIXES.filter((prefix) =>
    PAST_FIELDS.some((field) => get(`${prefix}${field}`).trim() !== ""),
  );
}

/** A template to fill in: the header, then one example. */
const TEMPLATE_EXAMPLE: PortalImportRecord = {
  sport: "football",
  cycle_year: "2027",
  first_name: "Jalen",
  last_name: "Example",
  status: "announced",
  entered_at: "2026-12-08",
  origin_school: "Weber State",
  origin_start_year: "2026",
  position: "WR",
  height: "6-0",
  weight: "185",
  class: "JR",
  hometown_city: "Boise",
  hometown_state: "ID",
  past_from_school: "Idaho State",
  past_from_start_year: "2024",
  past_from_end_year: "2025",
  past_entered_at: "2025-12-08",
  past_committed_at: "2025-12-20",
  past_class: "SO",
  past_2_from_school: "Montana State",
  past_2_from_start_year: "2023",
  past_2_from_end_year: "2023",
  source_type: "social",
  source_url: "https://x.com/example/status/1",
};

export const PORTAL_IMPORT_TEMPLATE = [
  TEMPLATE_COLUMNS.join(","),
  TEMPLATE_COLUMNS.map((name) => TEMPLATE_EXAMPLE[name] ?? "").join(","),
].join("\n");

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A typed date or time as an ISO instant, read in the time zone of whoever is
 * running this (the browser, in admin): "2026-12-08" is midnight that day,
 * "2026-12-08 14:30" is 2:30 PM. JavaScript alone reads a bare day as UTC
 * midnight, the evening before in the US. Anything unreadable is returned as
 * typed, for the server to reject.
 */
export function localDateToIso(value: string): string {
  const text = value.trim();
  if (!text) return "";
  const local = DAY_PATTERN.test(text)
    ? `${text}T00:00`
    : text.replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T");
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? text : date.toISOString();
}

/** 74, "74", "6-2", 6'2" → inches; anything else as typed. */
function heightInches(value: string): number | string | null {
  const text = value.trim();
  if (!text) return null;
  const feet = text.match(/^(\d)\s*(?:-|'|ft)\s*(\d{1,2})\s*(?:"|in)?$/);
  if (feet) return Number(feet[1]) * 12 + Number(feet[2]);
  return /^\d+$/.test(text) ? Number(text) : text;
}

/** Whether a yes/no cell says yes. */
export const isImportYes = (value: string) =>
  /^(y|yes|true|1|x)$/i.test(value.trim());

/**
 * One CSV record as an import row (the shape `portalImportRowSchema` checks).
 * Values are only trimmed and arranged here; the server judges them.
 */
export function csvRecordToRow(
  get: (column: PortalImportColumn) => string,
  toIso: (value: string) => string = localDateToIso,
) {
  const text = (column: PortalImportColumn) => get(column).trim() || null;
  const int = (column: PortalImportColumn) => {
    const value = text(column);
    return value === null ? null : /^\d+$/.test(value) ? Number(value) : value;
  };
  const at = (column: PortalImportColumn) => {
    const value = text(column);
    return value === null ? null : toIso(value);
  };
  const school = (name: PortalImportColumn, id?: PortalImportColumn) => {
    const schoolId = id ? text(id) : null;
    if (schoolId) return { schoolId };
    return text(name);
  };

  const committed = school("committed_school", "committed_school_id");
  const signed = school("signed_school", "signed_school_id") ?? committed;
  const events = [
    { type: "committed", occurredAt: at("committed_at"), school: committed },
    { type: "signed", occurredAt: at("signed_at"), school: signed },
    // A yes on the school they signed with. It has no day of its own: the
    // server files it right after their last move.
    {
      type: "enrolled",
      occurredAt: isImportYes(get("enrolled"))
        ? (at("signed_at") ?? at("committed_at") ?? at("entered_at"))
        : null,
      school: signed,
    },
    { type: "withdrew", occurredAt: at("withdrew_at"), school: null },
  ].filter((event) => event.occurredAt !== null);

  // Any past column starts an earlier move, so one without its school fails
  // the check instead of being dropped without a word. Each moved to the school
  // the one after it left, and the latest to origin_school (null).
  let nextSchool: ReturnType<typeof school> = null;
  const pastTransfers = filledPastPrefixes(get).map((prefix) => {
    const from = school(`${prefix}from_school`, `${prefix}from_school_id`);
    const to =
      school(`${prefix}to_school`, `${prefix}to_school_id`) ?? nextSchool;
    nextSchool = from;
    return {
      from,
      fromStartYear: int(`${prefix}from_start_year`),
      fromEndYear: int(`${prefix}from_end_year`),
      to,
      enteredAt: at(`${prefix}entered_at`),
      committedAt: at(`${prefix}committed_at`),
      signedAt: at(`${prefix}signed_at`),
      classAtEntry: text(`${prefix}class`)?.toUpperCase() ?? null,
    };
  });

  return {
    sport: text("sport")?.toLowerCase() ?? null,
    cycleYear: int("cycle_year"),
    firstName: text("first_name"),
    lastName: text("last_name"),
    suffix: text("suffix"),
    status: text("status")?.toLowerCase() ?? "entered",
    statusGiven: text("status") !== null,
    enteredAt: at("entered_at"),
    origin: school("origin_school", "origin_school_id"),
    originStartYear: int("origin_start_year"),
    position: text("position")?.toUpperCase() ?? null,
    heightIn: heightInches(get("height")),
    weightLb: int("weight"),
    classAtEntry: text("class")?.toUpperCase() ?? null,
    eligibilityYears: int("eligibility_years"),
    isGradTransfer: isImportYes(get("grad_transfer")),
    hometownCity: text("hometown_city"),
    hometownState: text("hometown_state"),
    highSchool: text("high_school"),
    events,
    pastTransfers,
    sourceType: text("source_type")?.toLowerCase() ?? null,
    sourceUrl: text("source_url"),
    sourceNote: text("source_note"),
    espnId: text("espn_id"),
    playerId: int("player_id"),
    newPlayer: isImportYes(get("new_player")),
  };
}

/** A record (as typed, maybe edited since) as the row the server checks. */
export function importRecordToRow(
  record: PortalImportRecord,
  toIso: (value: string) => string = localDateToIso,
) {
  return csvRecordToRow((column) => record[column] ?? "", toIso);
}

export interface ParsedPortalCsv {
  /** Lines in file order, as typed: `importRecordToRow` makes each a row. */
  records: PortalImportRecord[];
  /** Header cells this import doesn't read, so a typo'd column isn't silently ignored. */
  unknownColumns: string[];
  /** Required columns the header lacks. */
  missingColumns: PortalImportColumn[];
}

const REQUIRED_COLUMNS: PortalImportColumn[] = [
  "sport",
  "cycle_year",
  "first_name",
  "last_name",
  "entered_at",
];

/** A whole CSV file: the header row names the columns, in any order and case. */
export function parsePortalCsv(text: string): ParsedPortalCsv {
  const [header = [], ...records] = parseCsv(text);
  const known = new Set<string>(ALL_COLUMNS);
  const names = header.map((cell) =>
    cell.trim().toLowerCase().replace(/\s+/g, "_"),
  );
  const index = new Map<PortalImportColumn, number>();
  names.forEach((name, i) => {
    const column = name as PortalImportColumn;
    if (known.has(name) && !index.has(column)) index.set(column, i);
  });
  const missingColumns = REQUIRED_COLUMNS.filter((name) => !index.has(name));
  if (!index.has("origin_school") && !index.has("origin_school_id")) {
    missingColumns.push("origin_school");
  }
  return {
    records: records.map((cells) => {
      const record: PortalImportRecord = {};
      for (const [column, i] of index) {
        const value = cells[i]?.trim();
        if (value) record[column] = value;
      }
      return record;
    }),
    unknownColumns: names.filter((name) => name && !known.has(name)),
    missingColumns,
  };
}

// ---------- The row the server checks ----------

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const year = z.number().int().min(1990).max(2100);
/** An ISO instant (admin converts what you typed in your own zone). */
const instant = z.coerce
  .date({ message: "not a date: use 2026-12-08 or 2026-12-08 14:30" })
  .refine((value) => value.getTime() <= Date.now() + 86_400_000, {
    message: "is in the future",
  });

/** A school: our id, or a name looked up in the schools table. */
export const portalImportSchoolSchema = z.union([
  text(120),
  z.object({ schoolId: text(64) }),
]);

const eventSchema = z.object({
  type: z.enum(RECRUITMENT_EVENT_TYPES).exclude(["announced", "entered"]),
  occurredAt: instant,
  school: portalImportSchoolSchema.nullish(),
});

const pastTransferSchema = z.object({
  /** The school they left. */
  from: portalImportSchoolSchema,
  /** Seasons there, needed only if it isn't in their career yet. */
  fromStartYear: year.nullish(),
  fromEndYear: year.nullish(),
  /** Where they moved; defaults to the row's origin, the school they're at now. */
  to: portalImportSchoolSchema.nullish(),
  /**
   * Rarely known for an old move. Without it the school still joins their
   * career, but no transfer is recorded: we never publish a made-up date.
   */
  enteredAt: instant.nullish(),
  committedAt: instant.nullish(),
  signedAt: instant.nullish(),
  classAtEntry: z.enum(PLAYER_CLASS_CODES).nullish(),
  isGradTransfer: z.boolean().optional(),
});

export const portalImportRowSchema = z
  .object({
    sport: text(40),
    /** The season they'd next play: 2027 for the Dec 2026 / Jan 2027 window. */
    cycleYear: z.number().int().min(2000).max(2100),
    firstName: text(80),
    lastName: text(80),
    suffix: optionalText(10),
    /** `announced`: said they'll enter, not in yet (no moves allowed). */
    status: z.enum(["entered", "announced"]).default("entered"),
    /**
     * False: `status` was blank in the sheet, and only assumed. An old sheet
     * without it must not enter everyone who has announced since.
     */
    statusGiven: z.boolean().default(true),
    enteredAt: instant,
    /** The school they're leaving. */
    origin: portalImportSchoolSchema,
    originStartYear: year.nullish(),
    position: optionalText(8),
    heightIn: z.number().int().min(48).max(96).nullish(),
    weightLb: z.number().int().min(80).max(500).nullish(),
    classAtEntry: z.enum(PLAYER_CLASS_CODES).nullish(),
    eligibilityYears: z.number().int().min(0).max(6).nullish(),
    isGradTransfer: z.boolean().optional(),
    hometownCity: optionalText(80),
    hometownState: optionalText(40),
    highSchool: optionalText(120),
    /** Moves after entering, any order. */
    events: z.array(eventSchema).default([]),
    /** Earlier transfers, shown on their page like a live one. */
    pastTransfers: z.array(pastTransferSchema).default([]),
    sourceType: z.enum(EVENT_SOURCE_TYPES).nullish(),
    sourceUrl: z
      .string()
      .trim()
      .regex(/^https:\/\/\S+$/, "must start with https://")
      .max(500)
      .nullish(),
    sourceNote: optionalText(500),
    /** The number in their espn.com link. */
    espnId: z.string().trim().regex(/^\d+$/, "digits only").nullish(),
    playerId: z.number().int().positive().nullish(),
    newPlayer: z.boolean().optional(),
  })
  .refine((row) => !(row.playerId && row.newPlayer), {
    message: "set player_id or new_player, not both",
  });

export type PortalImportRow = z.infer<typeof portalImportRowSchema>;
export type PortalImportSchool = z.infer<typeof portalImportSchoolSchema>;

/** What happened to (or, in a preview, would happen to) one row. */
export type PortalImportOutcome =
  | "created"
  | "opened"
  | "updated"
  | "staged"
  | "entered"
  | "unchanged"
  | "skipped"
  | "failed";

export type PortalImportPastOutcome =
  "recorded" | "unchanged" | "skipped" | "failed";

export interface PortalImportResult {
  /** The row's position in the file, from 1, not counting the header. */
  line: number;
  name: string;
  outcome: PortalImportOutcome;
  note: string;
  playerId?: number;
  past: Array<{ outcome: PortalImportPastOutcome; note: string }>;
}
