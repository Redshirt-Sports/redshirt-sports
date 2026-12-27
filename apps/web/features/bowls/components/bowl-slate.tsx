import {
  type BowlMatchup,
  type BowlPick,
  bowlPlayoffLabel,
  bowlTeamName,
} from "@redshirt-sports/db/bowl-projections";
import { cn } from "@redshirt-sports/ui/lib/utils";

import CustomImage from "@/components/sanity-image";
import { bowlPickKey } from "@/features/bowls/bowls-queries";
import { TeamMark } from "@/features/rankings/components/team-mark";
import { TeamPageLink } from "@/features/rankings/components/team-page-link";

const ET = "America/New_York";
const dayKeyFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: ET,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const weekdayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: ET,
  weekday: "short",
});
const monthDayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: ET,
  month: "short",
  day: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: ET,
  hour: "numeric",
  minute: "2-digit",
});

export type BowlDay = {
  key: string;
  /** The first kickoff that day; null for bowls without a date. */
  date: Date | null;
  matchups: BowlMatchup[];
};

/** Bowls by Eastern date, in the order given; undated bowls last. */
export function groupBowlsByDay(matchups: BowlMatchup[]): BowlDay[] {
  const days = new Map<string, BowlDay>();
  for (const matchup of matchups) {
    const at = matchup.game.kickoffAt;
    const key = at ? dayKeyFormat.format(at) : "tba";
    const day = days.get(key) ?? { key, date: at, matchups: [] };
    day.matchups.push(matchup);
    days.set(key, day);
  }
  return [...days.values()].sort(
    (a, b) =>
      (a.date?.getTime() ?? Number.POSITIVE_INFINITY) -
      (b.date?.getTime() ?? Number.POSITIVE_INFINITY),
  );
}

/** "3:30" and "PM", or null when the kickoff time isn't set. */
function kickoffParts(game: BowlMatchup["game"]) {
  if (!game.kickoffAt || game.kickoffTimeTba) return null;
  const [clock, period] = timeFormat.format(game.kickoffAt).split(/\s/);
  return { clock, period };
}

function TeamLine({
  pick,
  isNew,
  linked,
  eager,
  mirrored = false,
}: {
  pick: BowlPick | null;
  isNew: boolean;
  linked: boolean;
  eager: boolean;
  /** Logo on the outside, on wide screens: the home side of "A vs B". */
  mirrored?: boolean;
}) {
  if (!pick) {
    return (
      <li
        className={cn(
          "flex min-h-9 items-center gap-3 text-muted-foreground",
          mirrored && "xl:flex-row-reverse",
        )}
      >
        <span
          aria-hidden
          className="size-7 shrink-0 rounded-full border border-dashed border-muted-foreground/50"
        />
        <span className="italic">Open spot</span>
      </li>
    );
  }
  const { team, replaces } = pick;
  const name = bowlTeamName(team);
  return (
    <li
      className={cn(
        "flex min-w-0 flex-col justify-center",
        mirrored && "xl:items-end xl:text-right",
      )}
    >
      <span
        className={cn(
          "flex min-h-9 min-w-0 items-center gap-3",
          mirrored && "xl:flex-row-reverse",
        )}
      >
        <TeamMark
          image={team.image}
          shortName={team.shortName}
          abbreviation={team.abbreviation}
          name={team.name}
          size="sm"
          eager={eager}
        />
        <span className="truncate font-semibold text-base sm:text-lg">
          {linked ? <TeamPageLink slug={team.slug}>{name}</TeamPageLink> : name}
        </span>
        {isNew ? (
          <span className="shrink-0 rounded-sm bg-primary px-1.5 py-0.5 font-display font-bold text-[0.625rem] text-primary-foreground uppercase tracking-[0.08em]">
            New
          </span>
        ) : null}
      </span>
      {replaces ? (
        <span
          className={cn(
            "pl-10 text-muted-foreground text-xs",
            mirrored && "xl:pr-10 xl:pl-0",
          )}
        >
          In for <s className="decoration-primary">{bowlTeamName(replaces)}</s>,
          who declined
        </span>
      ) : null}
    </li>
  );
}

function GameRow({
  matchup,
  newKeys,
  linked,
  eager,
  compact,
}: {
  matchup: BowlMatchup;
  newKeys: ReadonlySet<string>;
  linked: boolean;
  eager: boolean;
  compact: boolean;
}) {
  const { game, a, b } = matchup;
  const kickoff = kickoffParts(game);
  const isNew = (pick: BowlPick | null) =>
    !!pick && newKeys.has(bowlPickKey(game.id, pick.team.schoolId));
  const changed = isNew(a) || isNew(b);

  return (
    <li
      data-changed={changed || undefined}
      className={cn(
        "relative grid grid-cols-[4rem_minmax(0,1fr)] gap-x-4 gap-y-3 py-5 before:absolute before:inset-y-5 before:-left-3 before:w-0.5 before:rounded-full data-changed:before:bg-primary",
        // An article column is too narrow for three columns.
        !compact &&
          "sm:grid-cols-[5rem_minmax(0,16rem)_minmax(0,1fr)] sm:gap-x-8",
      )}
    >
      <p
        className={cn(
          "row-span-2 flex flex-col pt-0.5",
          !compact && "sm:row-span-1",
        )}
      >
        {kickoff ? (
          <>
            <span className="font-display font-bold text-xl tabular leading-none">
              {kickoff.clock}
            </span>
            <span className="mt-1 text-[0.6875rem] text-muted-foreground uppercase tracking-[0.08em]">
              {kickoff.period} ET
            </span>
          </>
        ) : (
          <span className="font-display font-bold text-muted-foreground text-xl leading-none">
            TBA
          </span>
        )}
      </p>

      <div
        className={cn(
          "flex min-w-0 items-start gap-3",
          !compact && "sm:col-start-2 sm:row-start-1 sm:pt-0.5",
        )}
      >
        {game.logo ? (
          <CustomImage
            image={game.logo as Parameters<typeof CustomImage>[0]["image"]}
            width={40}
            height={40}
            mode="contain"
            className="size-10 shrink-0 rounded-md bg-white object-contain p-1"
            alt={`${game.name} logo`}
            {...(eager
              ? {
                  loading: "eager" as const,
                  crossOrigin: "anonymous" as const,
                }
              : {})}
          />
        ) : null}
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className="font-bold font-display text-primary text-sm uppercase tracking-[0.06em]">
            {game.name}
          </h3>
          {game.playoffRound ? (
            <p className="font-semibold text-xs">
              {bowlPlayoffLabel(game.playoffRound)}
            </p>
          ) : null}
          {game.siteLabel ? (
            <p className="text-muted-foreground text-xs">{game.siteLabel}</p>
          ) : null}
          {game.tieIns.length > 0 ? (
            <p className="text-muted-foreground text-xs">
              {game.tieIns.join(" vs. ")}
            </p>
          ) : null}
        </div>
      </div>

      <ul
        aria-label={`${game.name} teams`}
        className={cn(
          "flex min-w-0 flex-col gap-1",
          !compact && "sm:col-start-3 sm:row-start-1",
          !compact &&
            "xl:grid xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] xl:items-start xl:gap-x-6",
        )}
      >
        <TeamLine
          pick={a}
          isNew={isNew(a)}
          linked={linked}
          eager={eager}
          mirrored={!compact}
        />
        {compact ? null : (
          <li
            aria-hidden
            className="hidden min-h-9 items-center font-display font-bold text-muted-foreground text-xs uppercase tracking-[0.08em] xl:flex"
          >
            vs
          </li>
        )}
        <TeamLine pick={b} isNew={isNew(b)} linked={linked} eager={eager} />
      </ul>
    </li>
  );
}

/**
 * The bowl schedule, day by day. Each date heads its games; on wide screens
 * it rides along in a rail as the day's games scroll past. `newKeys` marks
 * teams new to a bowl since the writer's previous week. `compact` keeps the
 * date above its games (for articles).
 */
export function BowlSlate({
  matchups,
  newKeys = new Set(),
  linked = true,
  eager = false,
  compact = false,
}: {
  matchups: BowlMatchup[];
  newKeys?: ReadonlySet<string>;
  linked?: boolean;
  eager?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="flex flex-col gap-8">
      {groupBowlsByDay(matchups).map((day, index) => {
        const headingId = `bowl-day-${day.key}`;
        const count = day.matchups.length;
        return (
          <section
            key={day.key}
            aria-labelledby={headingId}
            style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
            className={cn(
              "grid animate-slate-rise border-foreground border-t-2 pt-3",
              !compact && "lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-x-10",
            )}
          >
            <header
              className={cn(
                "flex items-baseline gap-x-3 self-start pb-1",
                !compact && "lg:sticky lg:top-20 lg:flex-col lg:pt-4",
              )}
            >
              <p className="kicker text-primary">
                {day.date ? weekdayFormat.format(day.date) : "Date"}
              </p>
              <h2
                id={headingId}
                className={cn(
                  "whitespace-nowrap font-bold font-display text-3xl tabular leading-none tracking-tight",
                  !compact && "lg:text-5xl",
                )}
              >
                {day.date ? monthDayFormat.format(day.date) : "TBA"}
              </h2>
              <p className="text-muted-foreground text-xs lg:mt-2">
                {count} {count === 1 ? "game" : "games"}
              </p>
            </header>
            <ol className="divide-y divide-border">
              {day.matchups.map((matchup) => (
                <GameRow
                  key={matchup.game.id}
                  matchup={matchup}
                  newKeys={newKeys}
                  linked={linked}
                  eager={eager}
                  compact={compact}
                />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
