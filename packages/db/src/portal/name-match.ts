// Deciding whether two records name the same player or the same school. Both
// duplicate queues fetch rough candidates with the trigram index, then judge
// each pair here. A trigram score over a whole name can't tell "DJ Williams"
// from "BJ Williams", or "McKinney" from "McKinney Boyd": a shared common word
// carries it. These rules compare word by word instead.

/** Levenshtein distance, giving up once it passes `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + cost,
      );
      current.push(value);
      best = Math.min(best, value);
    }
    if (best > max) return max + 1;
    previous = current;
  }
  return previous[b.length]!;
}

/**
 * Typos allowed in a word this long: none under 4 letters (so "Ty" isn't
 * "Jo"), one up to 7, two from 8.
 */
function typosAllowed(length: number) {
  if (length < 4) return 0;
  return length < 8 ? 1 : 2;
}

/** Spelled the same, or off by a typo or two for words long enough to tell. */
function closeSpelling(a: string, b: string) {
  const allowed = typosAllowed(Math.min(a.length, b.length));
  return editDistance(a, b, allowed) <= allowed;
}

/** Lowercase ASCII words, accents folded; apostrophes and periods join ("D'Andre", "L.J."). */
function words(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’.]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

// ---------- Players ----------

/**
 * First names that could be one person's: the same, a typo apart ("Malik",
 * "Maliek"), or one a short form of the other ("Cam", "Cameron"). Initials
 * ("DJ", "BJ") match only themselves.
 */
export function firstNamesMatch(a: string, b: string) {
  const x = words(a).join("");
  const y = words(b).join("");
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  if (short.length >= 3 && long.startsWith(short)) return true;
  return closeSpelling(x, y);
}

/**
 * Last names that could be one person's: the same, a typo apart ("Scott",
 * "Scotti"), or one inside the other as whole words ("Nunez", "Nunez Perez").
 */
export function lastNamesMatch(a: string, b: string) {
  const x = words(a);
  const y = words(b);
  if (x.length === 0 || y.length === 0) return false;
  if (closeSpelling(x.join(""), y.join(""))) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.every((word) => long.includes(word));
}

export interface DuplicatePlayerFacts {
  firstName: string;
  lastName: string;
  hometownCity: string | null;
  hometownState: string | null;
  hsGradYear: number | null;
  highSchoolId: number | null;
  highSchoolName: string | null;
  /** The high school's own place, to tell same-named schools apart. */
  highSchoolCity: string | null;
  highSchoolState: string | null;
}

export interface DuplicatePairSignals {
  sameHighSchool: boolean;
  sameHometown: boolean;
  sameClass: boolean;
  /** At or headed to the same college in a shared sport. */
  sameSchool: boolean;
}

const same = (a: string | null, b: string | null) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const differ = (a: string | null, b: string | null) =>
  !!a?.trim() && !!b?.trim() && !same(a, b);

/**
 * Whether two players are probably one person entered twice, and what they
 * share. Null when they aren't:
 *
 * 1. Both the first and the last names must match (see above). A shared
 *    common name alone, like "Johnson", is never enough.
 * 2. Anything both records fill in must agree: a different high school,
 *    hometown, or a class more than a year apart means two people.
 * 3. They must also share something: a high school, hometown, class or
 *    college.
 *
 * Two rows for the same high school (before they're merged) count as the
 * same school when their names read the same and their places don't differ.
 */
export function judgeDuplicatePair(
  a: DuplicatePlayerFacts,
  b: DuplicatePlayerFacts,
  sharedCollege: boolean,
): DuplicatePairSignals | null {
  if (!firstNamesMatch(a.firstName, b.firstName)) return null;
  if (!lastNamesMatch(a.lastName, b.lastName)) return null;

  const sameHighSchool =
    (a.highSchoolId !== null && a.highSchoolId === b.highSchoolId) ||
    (!!a.highSchoolName &&
      !!b.highSchoolName &&
      highSchoolNamesMatch(a.highSchoolName, b.highSchoolName) === "same" &&
      !differ(a.highSchoolCity, b.highSchoolCity) &&
      !differ(a.highSchoolState, b.highSchoolState));
  const bothHaveSchools =
    (a.highSchoolId ?? a.highSchoolName) !== null &&
    (b.highSchoolId ?? b.highSchoolName) !== null;
  if (bothHaveSchools && !sameHighSchool) return null;

  if (
    differ(a.hometownCity, b.hometownCity) ||
    differ(a.hometownState, b.hometownState)
  ) {
    return null;
  }
  if (
    a.hsGradYear !== null &&
    b.hsGradYear !== null &&
    Math.abs(a.hsGradYear - b.hsGradYear) > 1
  ) {
    return null;
  }

  const signals = {
    sameHighSchool,
    sameHometown: same(a.hometownCity, b.hometownCity),
    sameClass: a.hsGradYear !== null && a.hsGradYear === b.hsGradYear,
    sameSchool: sharedCollege,
  };
  return Object.values(signals).some(Boolean) ? signals : null;
}

// ---------- High schools ----------

/** Short forms read as their long form, so "St." and "Saint" agree. */
const SCHOOL_ABBREVIATIONS: Record<string, string> = {
  st: "saint",
  ste: "sainte",
  mt: "mount",
  ft: "fort",
  jr: "junior",
  sr: "senior",
  prep: "preparatory",
  acad: "academy",
  hs: "high",
  co: "county",
  hts: "heights",
  tech: "technical",
  twp: "township",
};

/**
 * Words that don't tell one school from another: "Chicago Hope" and "Chicago
 * Hope Academy", or "Glades Central" and "Glades Central Community", are one
 * school.
 */
const SCHOOL_FILLER = new Set([
  "the",
  "of",
  "high",
  "school",
  "senior",
  "junior",
  "community",
  "academy",
  "preparatory",
  "secondary",
]);

/** The words in a school's name that tell it apart, in order. */
export function highSchoolNameWords(name: string) {
  return words(name.replace(/['’]s\b/gi, "").replace(/&/g, " and "))
    .map((word) => SCHOOL_ABBREVIATIONS[word] ?? word)
    .filter((word) => !SCHOOL_FILLER.has(word));
}

/**
 * "same" when two names have the same telling words ("Brophy College Prep",
 * "Brophy College Preparatory"); "similar" when one word is a typo apart
 * ("Benedictine Colege Prep"); null otherwise. An extra real word makes
 * another school: "McKinney Boyd" isn't "McKinney", and "Lee's Summit North"
 * isn't "Lee's Summit".
 */
export function highSchoolNamesMatch(
  a: string,
  b: string,
): "same" | "similar" | null {
  const x = [...new Set(highSchoolNameWords(a))].sort();
  const y = [...new Set(highSchoolNameWords(b))].sort();
  if (x.length === 0 || y.length === 0 || x.length !== y.length) return null;
  const onlyX = x.filter((word) => !y.includes(word));
  const onlyY = y.filter((word) => !x.includes(word));
  if (onlyX.length === 0) return "same";
  if (onlyX.length === 1 && closeSpelling(onlyX[0]!, onlyY[0]!)) {
    return "similar";
  }
  return null;
}
