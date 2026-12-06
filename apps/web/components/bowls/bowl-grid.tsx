import {
  type BowlMatchup,
  type BowlPick,
  bowlTeamName,
} from "@redshirt-sports/db/bowl-projections";
import { cn } from "@redshirt-sports/ui/lib/utils";

import { TeamMark } from "@/components/rankings/team-mark";
import { TeamPageLink } from "@/components/rankings/team-page-link";
import CustomImage from "@/components/sanity-image";

const dayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "America/New_York",
});

const timeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "America/New_York",
  timeZoneName: "short",
});

/** "Sat, Dec 20 · 3:30 PM EST", "Sat, Dec 20 · Time TBA" or "Date TBA". */
export function bowlWhen(game: BowlMatchup["game"]) {
  if (!game.kickoffAt) return "Date TBA";
  const day = dayFormat.format(game.kickoffAt);
  return game.kickoffTimeTba
    ? `${day} · Time TBA`
    : `${day} · ${timeFormat.format(game.kickoffAt)}`;
}

function TeamLine({
  pick,
  linked,
  eager,
}: {
  pick: BowlPick | null;
  linked: boolean;
  eager: boolean;
}) {
  if (!pick) {
    return (
      <li className="flex min-h-7 items-center gap-2 text-muted-foreground italic">
        <span className="size-5 shrink-0 rounded-full border border-dashed border-border" />
        TBD
      </li>
    );
  }
  const { team, replaces } = pick;
  const name = bowlTeamName(team);
  return (
    <li className="flex min-h-7 flex-col justify-center">
      <span className="flex items-center gap-2">
        <TeamMark
          image={team.image}
          shortName={team.shortName}
          abbreviation={team.abbreviation}
          name={team.name}
          size="xs"
          eager={eager}
        />
        <span className="truncate font-semibold">
          {linked ? <TeamPageLink slug={team.slug}>{name}</TeamPageLink> : name}
        </span>
      </span>
      {replaces ? (
        <span className="ml-7 text-muted-foreground text-xs">
          Replaces {bowlTeamName(replaces)}, who declined
        </span>
      ) : null}
    </li>
  );
}

/**
 * Every bowl as a card: logo, name, date, and the two teams. `linked` makes
 * team names link to their pages (off for the share image); `eager` loads
 * logos at once for capture.
 */
export function BowlGrid({
  matchups,
  linked = true,
  eager = false,
  className,
}: {
  matchups: BowlMatchup[];
  linked?: boolean;
  eager?: boolean;
  className?: string;
}) {
  return (
    <ol className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {matchups.map(({ game, a, b }) => (
        <li
          key={game.id}
          className="flex min-w-0 items-start gap-3 rounded-lg border border-border bg-card p-3"
        >
          {game.logo ? (
            <CustomImage
              image={game.logo as Parameters<typeof CustomImage>[0]["image"]}
              width={48}
              height={48}
              mode="contain"
              className="size-12 shrink-0 rounded-md bg-white object-contain p-1"
              alt={`${game.name} logo`}
              {...(eager
                ? {
                    loading: "eager" as const,
                    crossOrigin: "anonymous" as const,
                  }
                : {})}
            />
          ) : (
            <span
              aria-hidden
              className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted font-display text-[0.6rem] font-bold uppercase"
            >
              Bowl
            </span>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h3 className="truncate font-display text-xs font-bold tracking-wide text-primary uppercase">
              {game.name}
            </h3>
            <p className="truncate text-muted-foreground text-xs">
              {bowlWhen(game)}
              {game.siteLabel ? ` · ${game.siteLabel}` : ""}
            </p>
            <ul className="flex flex-col gap-0.5 text-sm">
              <TeamLine pick={a} linked={linked} eager={eager} />
              <TeamLine pick={b} linked={linked} eager={eager} />
            </ul>
          </div>
        </li>
      ))}
    </ol>
  );
}
