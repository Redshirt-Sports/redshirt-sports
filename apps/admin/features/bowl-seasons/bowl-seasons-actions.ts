"use server";

import type { BowlPlayoffRound } from "@redshirt-sports/db/bowl-projections";
import {
  addBowlSeasonGames,
  BowlInputError,
  getSeasonForSport,
  getSportIdBySlug,
  removeBowlSeasonGame,
  updateBowlSeasonGame,
} from "@redshirt-sports/db/queries";
import { activeBowlGamesQuery } from "@redshirt-sports/sanity/queries";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ActionResult } from "@/components/searchable-picker";
import { BOWL_SPORT, bowlsSanity, storedLogo } from "@/features/bowls/bowls";
import { revalidateWebBowlsCache } from "@/features/bowls/revalidate-web-bowls";
import { requireArea } from "@/lib/access";
import { easternInputToDate } from "@/lib/bracket-season";

function failure(error: unknown): ActionResult {
  if (error instanceof BowlInputError) {
    return { ok: false, message: error.message };
  }
  console.error("Bowl season action failed", error);
  return { ok: false, message: "Saving the bowl list failed." };
}

function refresh(year: number) {
  revalidatePath("/bowls", "layout");
  after(() => revalidateWebBowlsCache({ sportSlug: BOWL_SPORT, year }));
}

/**
 * Adds every bowl still played (per Sanity) that the season's list lacks,
 * copying its current name and logo. Bowls already on the list keep theirs.
 */
export async function addBowlsFromSanityAction(
  year: number,
): Promise<ActionResult> {
  await requireArea("admin");
  try {
    const sportId = await getSportIdBySlug(BOWL_SPORT);
    const season = sportId ? await getSeasonForSport(sportId, year) : null;
    if (!season) {
      return { ok: false, message: `There is no ${year} football season.` };
    }
    const bowls = await bowlsSanity.fetch(activeBowlGamesQuery, {
      sport: BOWL_SPORT,
    });
    const added = await addBowlSeasonGames(
      season.id,
      bowls.flatMap((bowl) =>
        bowl.name && bowl.shortName && bowl.slug
          ? [
              {
                bowlSanityId: bowl._id,
                name: bowl.name,
                shortName: bowl.shortName,
                slug: bowl.slug,
                logo: storedLogo(bowl.logo),
                siteLabel:
                  [bowl.stadium, bowl.city].filter(Boolean).join(", ") || null,
                tieIns: (bowl.tieIns ?? []).flatMap((conference) =>
                  conference?.abbreviation ? [conference.abbreviation] : [],
                ),
              },
            ]
          : [],
      ),
    );
    refresh(year);
    return {
      ok: true,
      message:
        added === 0
          ? "Every bowl is already on the list"
          : `Added ${added} bowl${added === 1 ? "" : "s"}`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function saveBowlSeasonGameAction(input: {
  id: string;
  year: number;
  name: string;
  shortName: string;
  siteLabel: string | null;
  kickoffAt: string | null;
  kickoffTimeTba: boolean;
  playoffRound: BowlPlayoffRound | null;
}): Promise<ActionResult> {
  await requireArea("admin");
  // A TBA time is stored as noon Eastern, so the day can't slip either way.
  const kickoffInput =
    input.kickoffAt && input.kickoffTimeTba
      ? `${input.kickoffAt.slice(0, 10)}T12:00`
      : input.kickoffAt;
  const kickoffAt = kickoffInput ? easternInputToDate(kickoffInput) : null;
  if (input.kickoffAt && !kickoffAt) {
    return { ok: false, message: "Kickoff is not a valid date" };
  }
  try {
    await updateBowlSeasonGame({
      id: input.id,
      name: input.name,
      shortName: input.shortName,
      siteLabel: input.siteLabel?.trim() || null,
      kickoffAt,
      kickoffTimeTba: input.kickoffTimeTba,
      playoffRound: input.playoffRound,
    });
    refresh(input.year);
    return { ok: true, message: "Bowl saved" };
  } catch (error) {
    return failure(error);
  }
}

export async function removeBowlSeasonGameAction(input: {
  id: string;
  year: number;
}): Promise<ActionResult> {
  await requireArea("admin");
  try {
    await removeBowlSeasonGame(input.id);
    refresh(input.year);
    return { ok: true, message: "Bowl removed" };
  } catch (error) {
    return failure(error);
  }
}
