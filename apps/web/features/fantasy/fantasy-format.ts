export type FantasyFormState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "saved"; message: string };

export const IDLE: FantasyFormState = { status: "idle" };

export const LEAGUE_STATUS_LABELS: Record<string, string> = {
  setup: "Taking teams",
  drafting: "Draft next",
  in_season: "In season",
  complete: "Final",
};

export const SCORING_LABELS: Record<string, string> = {
  standard: "Standard",
  "half-ppr": "Half PPR",
  ppr: "PPR",
};

const kickoffFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
});

export function formatKickoff(kickoff: Date | null) {
  return kickoff ? `${kickoffFormat.format(kickoff)} ET` : "Time TBA";
}

const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
});

/** "Sep 1 – Sep 7" for a week that starts Tuesday and ends the next Tuesday. */
export function formatWeekRange(startsAt: Date, endsAt: Date) {
  const last = new Date(endsAt.getTime() - 1);
  return `${dayFormat.format(startsAt)} – ${dayFormat.format(last)}`;
}

const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** "Sat, Aug 29, 7:00 PM ET". */
export function formatDateTime(instant: Date) {
  return `${dateTimeFormat.format(instant)} ET`;
}

export const FANTASY_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DST"] as const;

/** A position filter from the URL, or undefined for all positions. */
export function positionParam(
  value: string | undefined,
): (typeof FANTASY_POSITIONS)[number] | undefined {
  return FANTASY_POSITIONS.find((position) => position === value);
}

export const TRANSACTION_LABELS: Record<string, string> = {
  add: "Added",
  drop: "Dropped",
  waiver: "Waiver claim",
  trade: "Trade",
};

export const CLAIM_REASONS: Record<string, string> = {
  taken: "another team got him first",
  drop_gone: "the player to drop had left your team",
  no_room: "there was no room on your roster",
};

/** The overall pick a team makes in a round of a snake draft. */
export function snakeOverall(round: number, teamIndex: number, teams: number) {
  return (
    (round - 1) * teams + (round % 2 === 1 ? teamIndex + 1 : teams - teamIndex)
  );
}

/** A search param that was given once, or undefined. */
export function oneParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}
