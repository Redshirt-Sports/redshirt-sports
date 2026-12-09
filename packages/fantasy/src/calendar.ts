/**
 * Fantasy weeks. ESPN's weeks don't fit fantasy: its "Week 1" covers both the
 * Week 0 and Week 1 weekends, so some players play twice in it. A fantasy week
 * runs Tuesday through Monday in Eastern time, so a Thursday-to-Monday slate
 * is one week and nobody plays twice in it.
 */

const EASTERN = "America/New_York";
const DAY = 86_400_000;

const dateParts = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
});

const WEEKDAY: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** The Eastern calendar date (YYYY-MM-DD) and weekday of an instant. */
function easternDay(instant: Date): { date: string; weekday: number } {
  const parts = Object.fromEntries(
    dateParts.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: WEEKDAY[parts.weekday ?? ""] ?? 0,
  };
}

const hourPart = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN,
  hour: "2-digit",
  hourCycle: "h23",
});

/** Midnight Eastern at the start of `date` (YYYY-MM-DD), across DST. */
export function easternMidnight(date: string): Date {
  for (const offset of [4, 5]) {
    const instant = new Date(`${date}T0${offset}:00:00Z`);
    if (
      easternDay(instant).date === date &&
      hourPart.format(instant) === "00"
    ) {
      return instant;
    }
  }
  throw new Error(`No Eastern midnight for ${date}.`);
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10);
}

/** The Tuesday (Eastern) that starts the fantasy week holding `kickoff`. */
export function fantasyWeekStart(kickoff: Date): string {
  const { date, weekday } = easternDay(kickoff);
  return addDays(date, -((weekday - 2 + 7) % 7));
}

export type FantasyWeek = {
  /** 1-based, in date order. */
  number: number;
  /** Tuesday, Eastern (YYYY-MM-DD). */
  startsOn: string;
  /** The following Monday, Eastern. */
  endsOn: string;
  /** Tuesday 00:00 Eastern. */
  startsAt: Date;
  /** The next Tuesday 00:00 Eastern (exclusive). */
  endsAt: Date;
  games: number;
  firstKickoff: Date;
  lastKickoff: Date;
};

/**
 * Group a season's kickoffs into fantasy weeks. Weeks with fewer than
 * `minGames` games are left out: in FCS that drops the playoff weekends, which
 * too few teams play for fantasy.
 */
export function buildFantasyWeeks(
  kickoffs: readonly Date[],
  { minGames = 30 }: { minGames?: number } = {},
): FantasyWeek[] {
  const byStart = new Map<string, Date[]>();
  for (const kickoff of kickoffs) {
    const start = fantasyWeekStart(kickoff);
    const list = byStart.get(start) ?? [];
    list.push(kickoff);
    byStart.set(start, list);
  }
  return [...byStart]
    .filter(([, games]) => games.length >= minGames)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([startsOn, games], index) => {
      const times = games.map((game) => game.getTime());
      return {
        number: index + 1,
        startsOn,
        endsOn: addDays(startsOn, 6),
        startsAt: easternMidnight(startsOn),
        endsAt: easternMidnight(addDays(startsOn, 7)),
        games: games.length,
        firstKickoff: new Date(Math.min(...times)),
        lastKickoff: new Date(Math.max(...times)),
      };
    });
}

const clockParts = new Intl.DateTimeFormat("en-US", {
  timeZone: EASTERN,
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
});

/** The Eastern weekday ("Sun"…) and hour (0–23) of an instant: when feeds run. */
export function easternClock(now: Date): { weekday: string; hour: number } {
  const parts = Object.fromEntries(
    clockParts.formatToParts(now).map((part) => [part.type, part.value]),
  );
  return { weekday: parts.weekday ?? "", hour: Number(parts.hour) };
}

/** The football season in play: January still belongs to last fall's. */
export function footballSeasonYear(now: Date): number {
  const year = now.getUTCFullYear();
  return now.getUTCMonth() === 0 ? year - 1 : year;
}
