import "server-only";

import {
  type BracketGameView,
  type BracketSideView,
  buildBracketView,
} from "@redshirt-sports/db/playoff-bracket";
import {
  getBracketEdition,
  getSeasonForSport,
  listBracketEditions,
  listBracketSchoolOptions,
  listCurrentBracketFormats,
  listProjectionWeeks,
} from "@redshirt-sports/db/queries";

import type {
  EditorGame,
  EditorSlot,
} from "@/features/brackets/components/bracket-editor";
import { requireArea } from "@/lib/access";
import {
  bracketFormatLabel,
  currentFootballSeasonYear,
  dateToEasternInput,
} from "@/lib/bracket-season";
import { resolvePublicSiteUrl } from "@/lib/site";

function sideLabel(side: BracketSideView) {
  const name = side.team
    ? (side.team.shortName ?? side.team.name ?? "Team")
    : side.placeholder;
  return side.team && side.showSeed ? `${side.seed}. ${name}` : name;
}

// Reads behind the brackets desk that must show the latest save, so none is
// cached: pages stream them inside Suspense.

/** Every bracket so far, and the formats and weeks a new one can start from. */
export async function getBracketsDesk() {
  await requireArea("brackets");
  const year = currentFootballSeasonYear();
  const [editions, formats] = await Promise.all([
    listBracketEditions(),
    listCurrentBracketFormats(year),
  ]);
  const football = await Promise.all(
    formats
      .filter((format) => format.sportSlug === "football")
      .map(async (format) => {
        const season = await getSeasonForSport(format.sportId, year);
        return {
          id: format.id,
          label: bracketFormatLabel(format),
          seasonId: season?.id ?? null,
          weeks: season ? await listProjectionWeeks(season.id) : [],
        };
      }),
  );
  return { year, editions, formats: football };
}

/**
 * One bracket for its editor: its slots and games as the editor edits them,
 * the preview, the schools to pick from, and where it shows on the site.
 * Null when it's gone.
 */
export async function getBracketEditionPage(editionId: string) {
  await requireArea("brackets");
  const detail = await getBracketEdition(editionId);
  if (!detail) return null;
  const { edition, spec } = detail;

  const schools = await listBracketSchoolOptions({
    seasonId: edition.seasonId,
    sportId: edition.sportId,
    divisionSlug: edition.divisionSlug,
  });
  const view = buildBracketView(spec, detail.slots, detail.games);

  const filled = new Map(detail.slots.map((slot) => [slot.slotKey, slot]));
  const slots: EditorSlot[] = spec.slots.map((slot) => {
    const entry = filled.get(slot.key);
    return {
      key: slot.key,
      seed: slot.seed,
      showSeed: slot.showSeed,
      schoolId: entry?.team.schoolId ?? null,
      bidType: (entry?.bidType ?? null) as EditorSlot["bidType"],
      bidLabel: entry?.bidLabel ?? null,
    };
  });

  const views = new Map<string, BracketGameView>(
    [
      ...view.left.columns.flatMap((column) => column.games),
      ...view.right.columns.flatMap((column) => column.games),
      view.final,
    ].map((game) => [game.key, game]),
  );
  const states = new Map(detail.games.map((game) => [game.gameKey, game]));
  const roundOrder = new Map(
    spec.rounds.map((round, index) => [round.key, index]),
  );
  const games: EditorGame[] = [...spec.games]
    .sort(
      (a, b) =>
        (roundOrder.get(a.roundKey) ?? 0) - (roundOrder.get(b.roundKey) ?? 0),
    )
    .map((game) => {
      const gameView = views.get(game.key)!;
      const state = states.get(game.key);
      return {
        key: game.key,
        roundLabel: game.roundLabel,
        sideALabel: sideLabel(gameView.sideA),
        sideBLabel: sideLabel(gameView.sideB),
        homeSide: (state?.homeSide ?? null) as EditorGame["homeSide"],
        siteLabel: state?.siteLabel ?? null,
        kickoffAt: state?.kickoffAt
          ? dateToEasternInput(state.kickoffAt)
          : null,
        kickoffTimeTba: state?.kickoffTimeTba ?? false,
        sideAScore: state?.sideAScore ?? null,
        sideBScore: state?.sideBScore ?? null,
      };
    });

  const base = `/college/${edition.sportSlug}/playoffs/${edition.divisionSlug}/${edition.year}`;
  const publicUrl = `${resolvePublicSiteUrl()}${
    edition.kind === "projection"
      ? `${base}/projections/week-${edition.weekNumber}`
      : base
  }`;

  return { edition, spec, view, slots, games, schools, publicUrl };
}
