import { compareBowlGames } from "@redshirt-sports/db/bowl-projections";
import {
  getSeasonForSport,
  getSportIdBySlug,
  listBowlSeasonGames,
} from "@redshirt-sports/db/queries";
import Link from "next/link";
import { Suspense } from "react";

import {
  BowlSeasonEditor,
  type BowlSeasonRow,
} from "@/components/bowl-season-editor";
import { requireArea } from "@/lib/access";
import { BOWL_SPORT } from "@/lib/bowls";
import {
  currentFootballSeasonYear,
  dateToEasternInput,
} from "@/lib/bracket-season";

function SeasonFallback() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="bg-muted h-9 w-64 max-w-full animate-pulse rounded" />
      <div className="bg-muted h-80 w-full animate-pulse rounded-xl" />
    </div>
  );
}

async function SeasonContent() {
  await requireArea("admin");
  const year = currentFootballSeasonYear();
  const sportId = await getSportIdBySlug(BOWL_SPORT);
  const season = sportId ? await getSeasonForSport(sportId, year) : null;
  const games = season ? await listBowlSeasonGames(season.id) : [];
  const rows: BowlSeasonRow[] = [...games]
    .sort(compareBowlGames)
    .map((game) => ({
      id: game.id,
      name: game.name,
      shortName: game.shortName,
      siteLabel: game.siteLabel,
      kickoffAt: game.kickoffAt ? dateToEasternInput(game.kickoffAt) : null,
      kickoffTimeTba: game.kickoffTimeTba,
      tieIns: game.tieIns,
      playoffRound: game.playoffRound,
    }));

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <Link
          href="/bowls"
          className="text-muted-foreground text-xs font-medium tracking-[0.18em] uppercase hover:underline"
        >
          Bowl projections
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">
          {year} bowl list
        </h1>
        <p className="text-muted-foreground max-w-2xl text-sm">
          The bowls every {year} projection fills. Mark the bowls hosting a
          playoff game: writers' projections leave those out (the playoff
          bracket covers them), and the official lineup labels them. Adding from
          Sanity copies each bowl's current name and logo into this season;
          renaming a bowl in Sanity later won't change {year}. Edit a name here
          to fix it for this season only.
        </p>
      </div>
      {season ? (
        <BowlSeasonEditor year={year} rows={rows} />
      ) : (
        <p className="text-muted-foreground text-sm">
          There is no {year} football season yet.
        </p>
      )}
    </div>
  );
}

export default function BowlSeasonPage() {
  return (
    <Suspense fallback={<SeasonFallback />}>
      <SeasonContent />
    </Suspense>
  );
}
