// What the High schools list is showing, read from the URL. Pure, so the
// page can parse it and the feature can trust it.

export const HIGH_SCHOOLS_PAGE_SIZE = 50;

const SORTS = ["name", "players", "newest"] as const;
const PLAYER_FILTERS = ["with", "without"] as const;

export interface HighSchoolFilters {
  query: string;
  /** Two-letter state, "none" for schools with no state, or null for any. */
  state: string | null;
  players: (typeof PLAYER_FILTERS)[number] | null;
  sort: (typeof SORTS)[number];
  page: number;
}

type RawSearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const oneOf = <T extends string>(
  options: readonly T[],
  value: string | undefined,
): T | null =>
  (options as readonly string[]).includes(value ?? "") ? (value as T) : null;

export function parseHighSchoolFilters(
  searchParams: RawSearchParams,
): HighSchoolFilters {
  const query = (first(searchParams.q) ?? "").trim().slice(0, 80);
  const state = (first(searchParams.state) ?? "").trim();
  const page = Number(first(searchParams.page));
  return {
    query,
    state:
      state === "none"
        ? "none"
        : /^[A-Za-z]{2}$/.test(state)
          ? state.toUpperCase()
          : null,
    players: oneOf(PLAYER_FILTERS, first(searchParams.players)),
    sort: oneOf(SORTS, first(searchParams.sort)) ?? "name",
    page: Number.isSafeInteger(page) && page > 1 ? page : 1,
  };
}
