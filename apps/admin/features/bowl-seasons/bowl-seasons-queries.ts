import "server-only";

import { compareBowlGames } from "@redshirt-sports/db/bowl-projections";
import {
  getSeasonForSport,
  getSportIdBySlug,
  listBowlSeasonGames,
} from "@redshirt-sports/db/queries";

import type { BowlSeasonRow } from "@/features/bowl-seasons/components/bowl-season-editor";
import { BOWL_SPORT } from "@/features/bowls/bowls";
import { requireArea } from "@/lib/access";
import {
  currentFootballSeasonYear,
  dateToEasternInput,
} from "@/lib/bracket-season";

/** This season's bowl list, in kickoff order, as the editor edits it. */
export async function getBowlSeason() {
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

  return { year, season, rows };
}
