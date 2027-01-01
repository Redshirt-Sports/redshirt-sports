// What a high school's own page would show, beyond its name and town. Every
// field is optional: a collected list fills in what it has, and only where
// the school on the list has nothing yet.

/** Links by what they're for, all full https URLs. */
export type HighSchoolSocials = Partial<Record<SocialKey, string>>;

export interface HighSchoolDetails {
  mascot: string | null;
  /** "#CD222A". */
  primaryColor: string | null;
  secondaryColor: string | null;
  address: string | null;
  zipCode: string | null;
  website: string | null;
  socials: HighSchoolSocials | null;
  /** "AHS". */
  abbreviation: string | null;
  /** Another name people use: "Cass Tech". */
  knownAs: string | null;
  stateAssociation: string | null;
}

/** Where a bare handle lives, by the end of its key. */
const HANDLE_SITES = {
  Twitter: "https://x.com/",
  Instagram: "https://www.instagram.com/",
};
const SOCIAL_HOSTS = {
  facebook: /(?:^|\.)facebook\.com$/,
  instagram: /(?:^|\.)instagram\.com$/,
  twitter: /(?:^|\.)(?:twitter|x)\.com$/,
  youtube: /(?:^|\.)youtube\.com$/,
};
const SOCIAL_KEYS = [
  "facebook",
  "instagram",
  "twitter",
  "youtube",
  "athleticsInstagram",
  "athleticsTwitter",
  "basketballInstagram",
  "basketballTwitter",
  "footballInstagram",
  "footballTwitter",
] as const;
type SocialKey = (typeof SOCIAL_KEYS)[number];

/** A web address as a link, or null. Only http and https, without ad tracking. */
function link(raw: string): URL | null {
  const text = raw
    .trim()
    .replace(/^h+t+p+(s?):\/\//i, "http$1://")
    .replace(/^www\.http/i, "http");
  if (!text || /\s/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z]+:/i.test(text) ? text : `http://${text}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  if (!/\.[a-z]{2,}$/i.test(url.hostname) || url.username) return null;
  for (const key of [...url.searchParams.keys()]) {
    if (/^(?:fbclid|gclid|utm_.*)$/i.test(key)) url.searchParams.delete(key);
  }
  return url;
}

function socialLink(key: SocialKey, value: string): string | null {
  for (const [ending, site] of Object.entries(HANDLE_SITES)) {
    if (!key.endsWith(ending)) continue;
    const handle = value.trim().replace(/^@/, "");
    return /^[\w.]{1,30}$/.test(handle) ? site + handle : null;
  }
  const url = link(value);
  const host = SOCIAL_HOSTS[key as keyof typeof SOCIAL_HOSTS];
  if (!url || !host.test(url.hostname) || url.pathname === "/") return null;
  // Channel ids keep their capitals; one in lowercase leads nowhere.
  if (/^\/channel\/(?!UC)/.test(url.pathname)) return null;
  const id = url.searchParams.get("id");
  url.protocol = "https:";
  url.hash = "";
  url.search = id ? `?id=${encodeURIComponent(id)}` : "";
  return url.href;
}

function readSocials(raw: string): HighSchoolSocials | null {
  let given: unknown;
  try {
    given = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof given !== "object" || given === null) return null;
  const socials: HighSchoolSocials = {};
  for (const key of SOCIAL_KEYS) {
    const value = (given as Record<string, unknown>)[key];
    const found = typeof value === "string" ? socialLink(key, value) : null;
    if (found) socials[key] = found;
  }
  return Object.keys(socials).length > 0 ? socials : null;
}

const text = (raw: string, max: number) => {
  const tidy = raw.trim().replace(/\s+/g, " ");
  return tidy && tidy.length <= max ? tidy : null;
};

const color = (raw: string) => {
  const hex = raw.trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(hex) ? hex : null;
};

/** Spreadsheets drop the zero New England ZIP codes start with. */
function zip(raw: string) {
  const [, five, four] = raw.trim().match(/^(\d{4,5})(?:-(\d{4}))?-?$/) ?? [];
  if (!five) return null;
  return five.padStart(5, "0") + (four ? `-${four}` : "");
}

/** `read` gives a column's text, or "" when the list doesn't have it. */
export function readHighSchoolDetails(
  read: (column: string) => string,
): HighSchoolDetails {
  const mascot = text(read("mascot"), 40);
  const abbreviation = text(read("abbreviation"), 10);
  return {
    // "Emerald Ridge Jaguars Puyallup, WA" is a whole school, not a mascot.
    mascot: mascot && !/,|high school/i.test(mascot) ? mascot : null,
    primaryColor: color(read("primary_color")),
    secondaryColor: color(read("secondary_color")),
    address: text(read("address"), 120),
    zipCode: zip(read("zip_code")),
    website: link(read("website"))?.href ?? null,
    socials: readSocials(read("socials")),
    abbreviation,
    knownAs: text(read("known_as"), 120),
    stateAssociation: text(read("state_association"), 120),
  };
}

/** `kept`, with anything it's missing taken from `other`. */
export function fillDetails(
  kept: HighSchoolDetails,
  other: HighSchoolDetails,
): HighSchoolDetails {
  return {
    mascot: kept.mascot ?? other.mascot,
    primaryColor: kept.primaryColor ?? other.primaryColor,
    secondaryColor: kept.secondaryColor ?? other.secondaryColor,
    address: kept.address ?? other.address,
    zipCode: kept.zipCode ?? other.zipCode,
    website: kept.website ?? other.website,
    socials: kept.socials ?? other.socials,
    abbreviation: kept.abbreviation ?? other.abbreviation,
    knownAs: kept.knownAs ?? other.knownAs,
    stateAssociation: kept.stateAssociation ?? other.stateAssociation,
  };
}
