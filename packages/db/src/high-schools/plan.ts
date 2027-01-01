import {
  highSchoolNamesMatch,
  highSchoolNameWords,
} from "../portal/name-match";
import type { HighSchoolDetails } from "./details";
import type { DirectorySchool } from "./directory";

// Deciding which schools in a file (the directory) are new. A school an editor
// already has keeps its name, town and players. When it might be one in the
// file but that isn't certain, the file's school is held back for an editor
// rather than added beside it.

export interface ListedSchool {
  id: number;
  name: string;
  city: string | null;
  state: string | null;
}

export type HeldReason =
  /** One school by that name in the state, in another town. */
  | "other_town"
  /** More than one it could be. */
  | "several"
  /** Same town, and a name a typo or a word apart. */
  | "similar_name";

export interface HeldSchool {
  listed: ListedSchool;
  reason: HeldReason;
  candidates: DirectorySchool[];
}

export interface HighSchoolPlan {
  add: DirectorySchool[];
  /** Schools on the list that are in the directory. */
  matched: number;
  /** Which directory school each one is, when the directory knows more about it. */
  details: { id: number; details: HighSchoolDetails }[];
  held: HeldSchool[];
  /** Schools on the list with nothing like them in the directory. */
  notFound: ListedSchool[];
}

const PLACE_WORDS: Record<string, string> = {
  st: "saint",
  ste: "sainte",
  mt: "mount",
  ft: "fort",
};

const placeKey = (city: string | null) =>
  (city ?? "")
    .toLowerCase()
    .replace(/['’.]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => PLACE_WORDS[word] ?? word)
    .join(" ");

/**
 * The telling words run together, so "Thunder Ridge" is "ThunderRidge"; the
 * whole name when it has none ("Preparatory Academy").
 */
const nameKey = (name: string) =>
  highSchoolNameWords(name).join("") || name.trim().toLowerCase();

/**
 * The name with only "High School" and the like dropped. Tells "Owasso High
 * School" from "Owasso Preparatory Academy" when the list says "Owasso".
 */
const plainName = (name: string) =>
  name
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/\b(the|senior|sr|high|school|hs)\b/g, " ")
    .trim()
    .replace(/\s+/g, " ");

const sameName = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** One name's words all in the other: "Oscar Smith", "Oscar F. Smith". */
function wordsContained(a: string, b: string) {
  const x = new Set(highSchoolNameWords(a));
  const y = new Set(highSchoolNameWords(b));
  if (x.size === 0 || y.size === 0) return false;
  const [short, long] = x.size <= y.size ? [x, y] : [y, x];
  return [...short].every((word) => long.has(word));
}

function group<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const at = key(item);
    const found = groups.get(at);
    if (found) found.push(item);
    else groups.set(at, [item]);
  }
  return groups;
}

export function planHighSchoolImport(
  directory: DirectorySchool[],
  listed: ListedSchool[],
): HighSchoolPlan {
  // The list allows one school per name and town.
  const schools = [
    ...new Map(
      directory
        .filter((school) => school.name && school.city && school.state)
        .map((school) => [
          `${school.name}|${school.city}|${school.state}`.toLowerCase(),
          school,
        ]),
    ).values(),
  ];
  const byName = group(schools, (school) => nameKey(school.name));
  const byTown = group(
    schools,
    (school) => `${school.state}|${placeKey(school.city)}`,
  );

  const claimed = new Set<DirectorySchool>();
  const details: HighSchoolPlan["details"] = [];
  const heldBack = new Set<DirectorySchool>();
  const held: HeldSchool[] = [];
  const notFound: ListedSchool[] = [];
  const unsettled: { listed: ListedSchool; named: DirectorySchool[] }[] = [];

  // Certain matches first, so no other school on the list can take them.
  for (const school of listed) {
    const named = (byName.get(nameKey(school.name)) ?? []).filter(
      (candidate) =>
        !school.state || candidate.state === school.state.toUpperCase(),
    );
    const inTown = named.filter(
      (candidate) =>
        school.state !== null &&
        placeKey(candidate.city) === placeKey(school.city),
    );
    const closest = (candidates: DirectorySchool[]) => {
      const plain = candidates.filter(
        (candidate) => plainName(candidate.name) === plainName(school.name),
      );
      return plain.length > 0 ? plain : candidates;
    };
    // "Asheville" and "Asheville School" are two schools in one town, so the
    // very same name settles it before the looser comparison is tried.
    const exact = inTown.filter((candidate) =>
      sameName(candidate.name, school.name),
    );
    const certain = exact.length > 0 ? exact : closest(inTown);
    if (certain.length === 1) {
      const match = certain[0]!;
      claimed.add(match);
      if (match.details)
        details.push({ id: school.id, details: match.details });
    } else {
      unsettled.push({
        listed: school,
        named: inTown.length > 0 ? certain : closest(named),
      });
    }
  }

  for (const { listed: school, named } of unsettled) {
    const hold = (reason: HeldReason, candidates: DirectorySchool[]) => {
      held.push({ listed: school, reason, candidates });
      for (const candidate of candidates) heldBack.add(candidate);
    };
    const open = named.filter((candidate) => !claimed.has(candidate));
    if (open.length > 0) {
      hold(open.length === 1 ? "other_town" : "several", open);
      continue;
    }
    const town = school.state
      ? `${school.state.toUpperCase()}|${placeKey(school.city)}`
      : "";
    const alike = (byTown.get(town) ?? []).filter(
      (candidate) =>
        !claimed.has(candidate) &&
        (highSchoolNamesMatch(candidate.name, school.name) !== null ||
          wordsContained(candidate.name, school.name)),
    );
    if (alike.length > 0) hold("similar_name", alike);
    else notFound.push(school);
  }

  return {
    add: schools.filter(
      (school) => !claimed.has(school) && !heldBack.has(school),
    ),
    matched: listed.length - unsettled.length,
    details,
    held,
    notFound,
  };
}
