import { parseCsv } from "../portal/import";
import type { HighSchoolDetails } from "./details";

// The federal school directory (NCES): every public school from the Common
// Core of Data, and private schools from the Private School Universe Survey.
// Each state writes names its own way ("ALLEN H S", "Allen High", "Allen
// Area SHS"), so names are put into one style before anything is matched.

export interface DirectorySchool {
  name: string;
  city: string;
  state: string;
  source: "public" | "private" | "collected";
  /** Only a collected list has these. */
  details?: HighSchoolDetails;
}

const PUBLIC_SCHOOLS_URL =
  "https://nces.ed.gov/opengis/rest/services/K12_School_Locations/EDGE_ADMINDATA_PUBLICSCH_2425/MapServer/1/query";
/** Open to 12th graders, and not an alternative or special education program. */
const PUBLIC_SCHOOLS_WHERE =
  "G12>0 AND SCHOOL_TYPE_TEXT IN ('Regular School','Career and Technical School')";
const PAGE_SIZE = 1000;
/** Pages asked for at once: quick, without leaning on a public service. */
const PAGES_AT_ONCE = 4;

// ---------- Names ----------

/** Written in capitals even in a title. */
const ACRONYMS = new Set([
  "basis",
  "idea",
  "ii",
  "iii",
  "isd",
  "iv",
  "kipp",
  "ne",
  "se",
  "steam",
  "stem",
  "sw",
  "usa",
  "yes",
]);
/** No vowels, but not initials either. */
const SHORT_WORDS = new Set([
  "blvd",
  "ctr",
  "dr",
  "ft",
  "hwy",
  "jr",
  "mr",
  "mrs",
  "ms",
  "mt",
  "schl",
  "sr",
  "st",
  "twp",
]);
const SMALL_WORDS = new Set([
  "a",
  "and",
  "at",
  "by",
  "for",
  "in",
  "of",
  "on",
  "the",
  "to",
]);

function titleWord(word: string, first: boolean) {
  const lower = word.toLowerCase();
  const bare = lower.replace(/[^a-z]/g, "");
  if (!first && SMALL_WORDS.has(lower)) return lower;
  if (ACRONYMS.has(bare)) return word.toUpperCase();
  if (
    bare.length >= 2 &&
    bare.length <= 4 &&
    !/[aeiouy]/.test(bare) &&
    !SHORT_WORDS.has(bare)
  ) {
    return word.toUpperCase();
  }
  if (/^([a-z]\.)+[a-z]?$/.test(lower)) return word.toUpperCase();
  return lower
    .replace(/[a-z]/, (letter) => letter.toUpperCase())
    .replace(/^Mc([a-z])/, (_, letter: string) => `Mc${letter.toUpperCase()}`)
    .replace(
      /^([DLO]['’])([a-z])/,
      (_, start: string, letter: string) => start + letter.toUpperCase(),
    );
}

/** Title case for text typed in capitals; anything else is left as written. */
function titleCase(text: string) {
  if (/[a-z]/.test(text)) return text;
  let first = true;
  return text.replace(/[^\s/()-]+/g, (word) => {
    const cased = titleWord(word, first);
    first = false;
    return cased;
  });
}

const tidy = (text: string) => text.trim().replace(/\s+/g, " ");

/** "ALLEN H S" and "Allen High" both read "Allen High School". */
export const directorySchoolName = (raw: string) =>
  expandSchoolName(titleCase(tidy(raw)));

/** Spell out the short forms in a name whose capitals are already right. */
export function expandSchoolName(cased: string) {
  let name = cased
    .replace(/\s*-\s*0\d$/, "")
    .replace(/\s*\(H\)$/i, "")
    .replace(/^(.*\S)\s*\(the\)$/i, "The $1");
  name = name
    .replace(/\bJ(?:r)?\.?\s?[/-]?\s?Sr\.?(?=\s|$)/gi, "Junior-Senior")
    .replace(/\bJSHS\b/gi, "Junior-Senior High School")
    .replace(/\bSHS\b/gi, "Senior High School")
    .replace(/\bH\.? ?S\.?(?=\s|$)/g, "High School")
    .replace(/\bPCS$/i, "Public Charter School")
    .replace(/\bCS$/i, "Charter School")
    .replace(/\bSchl?\b\.?/gi, "School")
    .replace(/\bAcad\b\.?/gi, "Academy")
    .replace(/\bCo\.?(?=\s)/g, "County")
    .replace(/\bTwp\b\.?/gi, "Township")
    .replace(/\bSr\.? High\b/gi, "Senior High")
    .replace(/\bJr\.? High\b/gi, "Junior High")
    .replace(/\b(St|Mt|Ft)(?= [A-Z])/g, "$1.")
    .replace(/\bHigh$/, "High School")
    .replace(/\bSchool School\b/g, "School");
  return tidy(name);
}

export function directoryCity(raw: string) {
  return titleCase(tidy(raw))
    .replace(/\b(St|Mt|Ft)(?= [A-Z])/g, "$1.")
    .replace(/\bMc (?=[A-Z])/g, "Mc")
    .replace(/\bTwp\b\.?/gi, "Township")
    .replace(/ C ?H$/i, " Court House");
}

function toSchool(
  source: DirectorySchool["source"],
  name: string,
  city: string,
  state: string,
): DirectorySchool {
  return {
    name: directorySchoolName(name),
    city: directoryCity(city),
    state: state.trim().toUpperCase(),
    source,
  };
}

// ---------- Public schools ----------

interface PublicSchoolsPage {
  count?: number;
  features?: {
    attributes: { SCH_NAME: string; LCITY: string; LSTATE: string };
  }[];
  error?: { message?: string };
}

async function askPublicSchools(
  params: Record<string, string>,
): Promise<PublicSchoolsPage> {
  const query = new URLSearchParams({
    where: PUBLIC_SCHOOLS_WHERE,
    f: "json",
    ...params,
  });
  const response = await fetch(`${PUBLIC_SCHOOLS_URL}?${query}`, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`NCES answered ${response.status}.`);
  // The service reports its own errors with a 200.
  const page = (await response.json()) as PublicSchoolsPage;
  if (page.error) throw new Error(`NCES: ${page.error.message ?? "error"}`);
  return page;
}

export async function fetchPublicHighSchools(): Promise<DirectorySchool[]> {
  const { count } = await askPublicSchools({ returnCountOnly: "true" });
  if (!count) throw new Error("NCES returned no public schools.");
  const offsets = Array.from(
    { length: Math.ceil(count / PAGE_SIZE) },
    (_, page) => page * PAGE_SIZE,
  );
  const schools: DirectorySchool[] = [];
  for (let i = 0; i < offsets.length; i += PAGES_AT_ONCE) {
    const pages = await Promise.all(
      offsets.slice(i, i + PAGES_AT_ONCE).map((offset) =>
        askPublicSchools({
          outFields: "NCESSCH,SCH_NAME,LCITY,LSTATE",
          orderByFields: "NCESSCH",
          returnGeometry: "false",
          resultOffset: String(offset),
          resultRecordCount: String(PAGE_SIZE),
        }),
      ),
    );
    for (const { attributes: row } of pages.flatMap((p) => p.features ?? [])) {
      schools.push(toSchool("public", row.SCH_NAME, row.LCITY, row.LSTATE));
    }
  }
  if (schools.length !== count) {
    throw new Error(`NCES returned ${schools.length} of ${count} schools.`);
  }
  return schools;
}

// ---------- Private schools ----------

/** The survey's CSV (`pss2324_pu.csv`), keeping schools with 12th graders. */
export function parsePrivateHighSchools(csv: string): DirectorySchool[] {
  const [header = [], ...rows] = parseCsv(csv);
  const column = (name: string) => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`The private school file has no ${name}.`);
    return index;
  };
  const name = column("PINST");
  const grade12 = column("P300");
  const mail = { city: column("PCITY"), state: column("PSTABB") };
  // Filled in only when the school isn't at its mailing address.
  const site = { city: column("PL_CIT"), state: column("PL_STABB") };
  return rows
    .filter((row) => Number(row[grade12]) > 0)
    .map((row) => {
      const at =
        row[site.city]?.trim() && row[site.state]?.trim() ? site : mail;
      return toSchool("private", row[name]!, row[at.city]!, row[at.state]!);
    });
}
