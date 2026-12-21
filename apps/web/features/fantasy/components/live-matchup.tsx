"use client";

import type { MatchupSide } from "@redshirt-sports/db/fantasy";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { useEffect, useState } from "react";

import { SchoolLogo } from "@/features/fantasy/components/school-logo";

/** How often a live matchup asks for new points; the CDN copy refreshes about as often. */
export const LIVE_POLL_MS = 60_000;

type Live = {
  /** The week's shared live-points file. */
  url: string;
};

const timeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

/** A side with points from the live file where it has them. */
function withPoints(
  side: MatchupSide,
  points: Record<string, number> | null,
): MatchupSide {
  if (!points) return side;
  const starters = side.starters.map((player) => ({
    ...player,
    points: points[player.athleteId] ?? player.points,
  }));
  const total = starters.reduce((sum, row) => sum + (row.points ?? 0), 0);
  return { ...side, starters, points: Math.round(total * 100) / 100 };
}

function Side({ side, winning }: { side: MatchupSide; winning: boolean }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="truncate text-xl font-semibold">
          {side.seed ? (
            <span className="text-muted-foreground mr-1 text-sm">
              #{side.seed}
            </span>
          ) : null}
          {side.name}
        </h2>
        <p
          className={cn(
            "text-3xl font-bold tabular-nums",
            !winning && "text-muted-foreground",
          )}
        >
          {side.points.toFixed(1)}
        </p>
      </div>
      <ul className="flex flex-col divide-y text-sm">
        {side.starters.map((player) => (
          <li
            key={player.athleteId}
            className="flex items-center justify-between gap-2 py-2"
          >
            <span className="flex min-w-0 items-center gap-3">
              <span className="text-muted-foreground w-10 shrink-0">
                {player.slot}
              </span>
              <SchoolLogo
                logo={player.schoolLogo}
                logoDark={player.schoolLogoDark}
                school={player.school}
                size="md"
              />
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {player.name}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  {player.position}
                  {player.school ? ` · ${player.school}` : ""}
                </span>
              </span>
            </span>
            <span className="tabular-nums">
              {player.points === null ? "–" : player.points.toFixed(1)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Both sides of a matchup. While the week is in play it polls the week's
 * shared live-points file (one CDN copy for every viewer) and adds up the
 * totals here, pausing while the tab is hidden.
 */
export function LiveMatchup({
  home,
  away,
  isPlayoff,
  live,
}: {
  home: MatchupSide;
  away: MatchupSide | null;
  isPlayoff: boolean;
  /** Null once the week is over: the server's points are final. */
  live: Live | null;
}) {
  const [points, setPoints] = useState<Record<string, number> | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const url = live?.url ?? null;

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const load = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const response = await fetch(url);
        if (!response.ok) return;
        const body = (await response.json()) as {
          at: string;
          points: Record<string, number>;
        };
        if (cancelled) return;
        setPoints(body.points);
        setUpdatedAt(new Date(body.at));
      } catch {
        // A missed poll leaves the last points up; the next one tries again.
      }
    };
    const timer = setInterval(load, LIVE_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url]);

  const homeNow = withPoints(home, points);
  const awayNow = away ? withPoints(away, points) : null;

  return (
    <>
      {live ? (
        <p
          aria-live="polite"
          className="text-muted-foreground flex h-5 items-center gap-2 text-sm"
        >
          <span
            aria-hidden="true"
            className="size-2 animate-pulse rounded-full bg-red-600"
          />
          {updatedAt
            ? `Live · updated ${timeFormat.format(updatedAt)}`
            : "Live · points update every minute"}
        </p>
      ) : null}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Side
          side={homeNow}
          winning={!awayNow || homeNow.points >= awayNow.points}
        />
        {awayNow ? (
          <Side side={awayNow} winning={awayNow.points >= homeNow.points} />
        ) : (
          <p className="text-muted-foreground rounded-lg border p-6">
            {isPlayoff ? "A first-round bye." : "A bye week: no opponent."}
          </p>
        )}
      </div>
    </>
  );
}
