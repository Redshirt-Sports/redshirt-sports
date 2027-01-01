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
