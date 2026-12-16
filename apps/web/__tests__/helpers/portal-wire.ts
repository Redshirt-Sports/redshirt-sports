import {
  type PortalWireData,
  type PortalWirePage,
  type PublishedWireRow,
  WIRE_PAGE_SIZE,
} from "@redshirt-sports/db/portal";

let nextId = 1;

/** A published wire row with sensible defaults. */
export function wireRow(
  overrides: Partial<PublishedWireRow> = {},
): PublishedWireRow {
  const eventId = overrides.eventId ?? nextId++;
  return {
    v: 1,
    eventId,
    type: "entered",
    occurredAt: "2026-01-05T17:00:00.000Z",
    superseded: false,
    playerId: 100000 + eventId,
    slug: "jalen-brooks",
    firstName: "Jalen",
    lastName: "Brooks",
    isGradTransfer: false,
    recruitmentId: eventId,
    status: "entered",
    origin: {
      schoolId: "montana",
      divisionId: "d1",
      subdivisionId: "fcs",
      conferenceId: "big-sky",
    },
    ...overrides,
  };
}

export function wireData(rows: PublishedWireRow[]): PortalWireData {
  return {
    v: 1,
    sport: { slug: "football", name: "Football" },
    cycleYear: 2026,
    rows,
    schools: {
      montana: {
        name: "University of Montana",
        shortName: "Montana",
        abbreviation: "UM",
        slug: "montana",
        image: null,
      },
      boise: {
        name: "Boise State University",
        shortName: null,
        abbreviation: null,
        slug: "boise-state",
        image: null,
      },
    },
    levels: {
      d1: { name: "NCAA DI", slug: "d1", parentId: null },
      fcs: { name: "FCS", slug: "fcs", parentId: "d1" },
      fbs: { name: "FBS", slug: "fbs", parentId: "d1" },
      naia: { name: "NAIA", slug: "naia", parentId: null },
    },
    conferences: {
      "big-sky": { name: "Big Sky Conference", shortName: "Big Sky" },
    },
  };
}

/**
 * A stand-in for the tracker's JSON: the page the server would send for a
 * query string, filtered the way `getPublishedWirePage` filters in SQL. The
 * SQL itself is tested against Postgres in `packages/db/integration`.
 */
export function fakeWirePage(
  all: PublishedWireRow[],
  search = "",
  pageSize = WIRE_PAGE_SIZE,
): PortalWirePage {
  const params = new URLSearchParams(search);
  const data = wireData(all);
  const latest = new Map<number, PublishedWireRow>();
  for (const row of all) {
    if (!latest.has(row.recruitmentId)) latest.set(row.recruitmentId, row);
  }
  const levelIds = new Set(
    Object.entries(data.levels)
      .filter(([, level]) => level.slug === params.get("division"))
      .map(([id]) => id),
  );
  const key = (place: PublishedWireRow["origin"] | undefined) => {
    if (!place) return null;
    if (place.schoolId) {
      return data.schools[place.schoolId]?.slug ?? place.schoolId;
    }
    return place.schoolName ? `name:${place.schoolName}` : null;
  };
  const name = (place: PublishedWireRow["origin"] | undefined) =>
    place?.schoolId
      ? (data.schools[place.schoolId]?.shortName ??
        data.schools[place.schoolId]?.name ??
        "")
      : (place?.schoolName ?? "");
  const tab = (status: PublishedWireRow["status"]) =>
    status === "signed" || status === "enrolled" ? "committed" : status;
  const words = (params.get("q") ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  let players = [...latest.values()].filter((row) => {
    const positions = params.getAll("pos");
    if (positions.length && !positions.includes(row.position ?? "")) {
      return false;
    }
    if (params.get("class") && row.classAtEntry !== params.get("class")) {
      return false;
    }
    if (params.get("grad") === "1" && !row.isGradTransfer) return false;
    if (params.get("division")) {
      const places = [row.origin, row.destination];
      if (
        !places.some(
          (place) =>
            (place?.divisionId && levelIds.has(place.divisionId)) ||
            (place?.subdivisionId && levelIds.has(place.subdivisionId)),
        )
      ) {
        return false;
      }
    }
    const school = params.get("school");
    if (
      school &&
      key(row.origin) !== school &&
      key(row.destination) !== school
    ) {
      return false;
    }
    const text = [
      row.firstName,
      row.lastName,
      name(row.origin),
      name(row.destination),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
  if (params.get("sort") === "oldest") players.reverse();
  if (params.get("sort") === "name") {
    players.sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName) ||
        a.firstName.localeCompare(b.firstName),
    );
  }
  // The eligibility counts: every filter but eligibility, status included.
  // Only years someone reported, fewest first.
  const status = params.get("status");
  const perYear = new Map<number, number>();
  let unknown = 0;
  for (const row of players) {
    if (status && tab(row.status) !== status) continue;
    if (row.eligibilityYears === undefined) unknown += 1;
    else {
      perYear.set(
        row.eligibilityYears,
        (perYear.get(row.eligibilityYears) ?? 0) + 1,
      );
    }
  }
  const eligibility = {
    years: [...perYear]
      .sort(([a], [b]) => a - b)
      .map(([years, count]) => ({ years, players: count })),
    unknown,
  };
  const picked = params.getAll("elig").map(Number);
  if (picked.length) {
    players = players.filter(
      (row) =>
        row.eligibilityYears !== undefined &&
        picked.includes(row.eligibilityYears),
    );
  }
  const counts = {
    all: players.length,
    announced: 0,
    entered: 0,
    committed: 0,
    withdrawn: 0,
  };
  for (const row of players) counts[tab(row.status)] += 1;
  if (status) players = players.filter((row) => tab(row.status) === status);
  const total = players.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Number(params.get("page")) || 1), pages);
  const shown = new Set(
    players
      .slice((page - 1) * pageSize, page * pageSize)
      .map((row) => row.recruitmentId),
  );
  const order = [...shown];
  const rows = all
    .filter((row) => shown.has(row.recruitmentId))
    .sort(
      (a, b) => order.indexOf(a.recruitmentId) - order.indexOf(b.recruitmentId),
    );
  return { ...wireData(rows), counts, eligibility, total, page, pageSize };
}

/** `fetch` answering the tracker's JSON from these rows. */
export function fakeTrackerFetch(all: PublishedWireRow[]) {
  return vi.fn(async (url: string) => {
    const [path, search = ""] = url.split("?");
    const body = path!.endsWith("/schools")
      ? { v: 1, schools: fakeSchoolOptions(all) }
      : fakeWirePage(all, search);
    return { ok: true, status: 200, json: async () => body };
  });
}

/** The school filter's choices for these rows. */
export function fakeSchoolOptions(all: PublishedWireRow[]) {
  const data = wireData(all);
  const options = new Map<
    string,
    {
      key: string;
      name: string;
      school: PortalWireData["schools"][string] | null;
      levelIds: string[];
    }
  >();
  for (const row of all) {
    for (const place of [row.origin, row.destination]) {
      if (!place) continue;
      const school = place.schoolId
        ? (data.schools[place.schoolId] ?? null)
        : null;
      const key = place.schoolId
        ? (school?.slug ?? place.schoolId)
        : place.schoolName
          ? `name:${place.schoolName}`
          : null;
      if (!key) continue;
      const levelIds = [place.divisionId, place.subdivisionId].filter(
        (id): id is string => Boolean(id),
      );
      const known = options.get(key);
      if (known) {
        known.levelIds = [...new Set([...known.levelIds, ...levelIds])];
        continue;
      }
      options.set(key, {
        key,
        name: place.schoolId
          ? (school?.shortName ?? school?.name ?? "Unknown school")
          : (place.schoolName ?? ""),
        school,
        levelIds,
      });
    }
  }
  return [...options.values()].sort((a, b) => a.name.localeCompare(b.name));
}
