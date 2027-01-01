import type { HighSchoolDetails } from "./details";

// How school names and towns are written on the list. Sources abbreviate
// their own way ("Allen HS", "Dale Co Sch"), so each is put into one style
// before anything is matched.

export interface DirectorySchool {
  name: string;
  city: string;
  state: string;
  details?: HighSchoolDetails;
}

const SMALL_WORDS = new Set(["and", "at", "by", "in", "of", "on", "the"]);

/** Title case for a town typed in capitals; anything else is left as written. */
function titleCase(text: string) {
  if (/[a-z]/.test(text)) return text;
  return text
    .toLowerCase()
    .replace(/[^\s/()-]+/g, (word, at: number) =>
      at > 0 && SMALL_WORDS.has(word)
        ? word
        : word
            .replace(/[a-z]/, (letter) => letter.toUpperCase())
            .replace(
              /^(Mc|[DLO]['’])([a-z])/,
              (_, start: string, letter: string) =>
                start + letter.toUpperCase(),
            ),
    );
}

export const tidy = (text: string) => text.trim().replace(/\s+/g, " ");

/** Spell out the short forms in a name whose capitals are already right. */
export function expandSchoolName(cased: string) {
  // Tidied first, so no pattern here can meet a long run of spaces.
  let name = tidy(cased)
    .replace(/ ?- ?0\d$/, "")
    .replace(/ ?\(H\)$/i, "")
    .replace(/^(.*\S) ?\(the\)$/i, "The $1");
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
