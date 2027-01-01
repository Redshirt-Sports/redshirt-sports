import { parseCsv } from "../portal/import";
import { US_STATE_NAMES } from "../portal/us-states";
import { fillDetails, readHighSchoolDetails } from "./details";
import {
  type DirectorySchool,
  directoryCity,
  expandSchoolName,
  tidy,
} from "./directory";

// A hand-collected list of high schools: a CSV with `name`, `city` and
// `state` columns, and any of the ones `readHighSchoolDetails` reads. (Its
// `is_private` and coordinates are left alone: they're wrong for thousands of
// schools.) It names schools the way editors do ("Allen", not "Allen High
// School"), but it also has schools entered twice, middle schools, and club
// teams, which are left out here.

export type SkippedReason =
  /** No city, no US state, or a school in another country. */
  | "no_us_town"
  /** An elementary or middle school, a detention center, a club team, or a placeholder. */
  | "not_a_high_school"
  /** A second team of a school on the list: "IMG Academy Blue". */
  | "extra_team"
  /** On the list already, maybe written another way: "York" and "York HS". */
  | "repeated";

export interface SkippedSchool {
  name: string;
  city: string;
  state: string;
  reason: SkippedReason;
}

const FOREIGN = /\([^()]*\b(?:alberta|british columbia|ontario|australian?)\)/i;
/** The longest name the list takes. One longer row would stop the whole import. */
const MAX_NAME = 120;
const PLACEHOLDER = /^unknown$|\bdelete$/i;
const DETENTION = /\b(?:juvenile|juv|correction(?:al)?|detention)\b/i;
const CLUB = /\blax$|\b(?:lacrosse|winter) club\b|\bfootball recruiting\b|\[/i;
const LOWER_SCHOOL =
  /\b(?:elementary|elem)\b|\bmiddle(?: (?:school|sch))?$|\bm\.?s\.?$/i;
const UPPER_SCHOOL = /\b(?:high|hs|senior|sr|secondary|college|k-?12)\b/i;
const TEAM =
  / (?:black|blue|gold|gray|green|maroon|navy|orange|purple|red|royal|silver|teal|white|state|national|junior national|post ?-?grad(?:uate)?|jv|varsity)$/i;

/**
 * Not "a" or "day", which are usually an initial ("John A Coleman") or part of
 * the name ("Greenwich Country Day"): only "City on a Hill" and "Seventh-day".
 */
const SMALL_WORDS =
  /(?<=\S[ -])(?:and|at|by|for|in|of|on|the|to)(?=[ -]|$)|(?<=\bon )a(?= )|(?<=\bseventh-)day\b/gi;

/** "Tri-city Academy Of Arts" to "Tri-City Academy of Arts". */
function fixCase(text: string) {
  return text
    .replace(/(?<=\p{L}[-/])\p{Ll}(?=\p{L})/gu, (letter) =>
      letter.toUpperCase(),
    )
    .replace(
      /\bMc(\p{Ll})/gu,
      (_, letter: string) => `Mc${letter.toUpperCase()}`,
    )
    .replace(/\bKipp\b/g, "KIPP")
    .replace(SMALL_WORDS, (word) => word.toLowerCase());
}

export function collectedSchoolName(raw: string) {
  const name = tidy(raw)
    .replace(/''/g, "'")
    .replace(/ - \d+$/, "")
    .replace(/ ?\(American Samoa\)$/i, "")
    .replace(/^(.*\S), the$/i, "The $1")
    // Cut short where "High School" was taken off: "Manistique Middle And".
    .replace(/ (?:middle|elementary|elem) (?:and|&)(?: schl)?$/i, "")
    .replace(/ (?:and|&) (?:middle|elementary)(?: school| schl)?$/i, "")
    .replace(/\bSch$/i, "School");
  return expandSchoolName(fixCase(name));
}

/**
 * One key for a school however it's written: "York" and "York HS", "St.
 * Mary's" and "Saint Marys". "School" stays, because Asheville and Asheville
 * School are two schools.
 */
const sameSchoolKey = (school: DirectorySchool) =>
  [school.name.replace(/ (?:senior )?high school$/i, ""), school.city]
    .map((text) =>
      text
        .toLowerCase()
        .replace(/['’.]/g, "")
        .replace(/\bsaint\b/g, "st")
        .replace(/\bmount\b/g, "mt")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim(),
    )
    .concat(school.state)
    .join("|");

export function parseCollectedHighSchools(csv: string): {
  schools: DirectorySchool[];
  skipped: SkippedSchool[];
} {
  const [header = [], ...rows] = parseCsv(csv);
  const column = (name: string) => {
    const index = header.findIndex((cell) => cell.trim() === name);
    if (index < 0) throw new Error(`The list has no ${name} column.`);
    return index;
  };
  const at = {
    name: column("name"),
    city: column("city"),
    state: column("state"),
  };

  const columns = new Map(header.map((cell, index) => [cell.trim(), index]));

  const skipped: SkippedSchool[] = [];
  const kept = new Map<string, DirectorySchool>();
  for (const row of rows) {
    const raw = {
      name: row[at.name]?.trim() ?? "",
      city: row[at.city]?.trim() ?? "",
      state: row[at.state]?.trim().toUpperCase() ?? "",
    };
    const skip = (reason: SkippedReason) => skipped.push({ ...raw, reason });
    const school: DirectorySchool = {
      name: collectedSchoolName(raw.name),
      city: directoryCity(fixCase(raw.city)),
      state: /\(American Samoa\)/i.test(raw.name) ? "AS" : raw.state,
      details: readHighSchoolDetails(
        (name) => row[columns.get(name) ?? -1] ?? "",
      ),
    };
    if (
      !raw.city ||
      !(school.state in US_STATE_NAMES) ||
      FOREIGN.test(raw.name)
    ) {
      skip("no_us_town");
    } else if (
      !school.name ||
      school.name.length > MAX_NAME ||
      PLACEHOLDER.test(raw.name) ||
      DETENTION.test(raw.name) ||
      CLUB.test(raw.name) ||
      (LOWER_SCHOOL.test(school.name) && !UPPER_SCHOOL.test(school.name))
    ) {
      skip("not_a_high_school");
    } else {
      const key = sameSchoolKey(school);
      const first = kept.get(key);
      if (first) {
        first.details = fillDetails(first.details!, school.details!);
        skip("repeated");
      } else {
        kept.set(key, school);
      }
    }
  }

  const schools: DirectorySchool[] = [];
  for (const school of kept.values()) {
    const base = school.name.replace(TEAM, "");
    if (
      base !== school.name &&
      kept.has(sameSchoolKey({ ...school, name: base }))
    ) {
      const { name, city, state } = school;
      skipped.push({ name, city, state, reason: "extra_team" });
    } else {
      schools.push(school);
    }
  }
  return { schools, skipped };
}
