import type {
  BowlMatchup,
  BowlPick,
  BowlSeasonGame,
  BowlTeam,
} from "@redshirt-sports/db/bowl-projections";
import type { BowlProjectionSummary } from "@redshirt-sports/db/queries";

import type {
  BowlAuthor,
  BowlEdition,
  BowlPageModel,
} from "@/features/bowls/bowls-queries";

export function bowlTeam(
  schoolId: string,
  overrides: Partial<BowlTeam> = {},
): BowlTeam {
  return {
    schoolId,
    name: `${schoolId} University`,
    shortName: schoolId,
    abbreviation: null,
    slug: schoolId.toLowerCase(),
    image: null,
    ...overrides,
  };
}

export function bowlGame(
  overrides: Partial<BowlSeasonGame> = {},
): BowlSeasonGame {
  return {
    id: "game-citrus",
    bowlSanityId: "bowl-citrus",
    name: "Citrus Bowl",
    shortName: "Citrus",
    slug: "citrus",
    logo: { id: "image-citrus" },
    siteLabel: "Camping World Stadium, Orlando, Fla.",
    kickoffAt: new Date("2026-12-31T20:00:00Z"),
    kickoffTimeTba: false,
    tieIns: ["SEC", "Big Ten"],
    playoffRound: null,
    ...overrides,
  };
}

export function bowlPick(
  seasonGameId: string,
  side: "a" | "b",
  team: BowlTeam,
  replaces: BowlTeam | null = null,
): BowlPick {
  return { seasonGameId, side, team, replaces };
}

/** A filled bowl, a half-filled undated one, and an empty TBA one. */
export function bowlMatchups(): BowlMatchup[] {
  const citrus = bowlGame();
  const cure = bowlGame({
    id: "game-cure",
    name: "Cure Bowl",
    shortName: "Cure",
    slug: "cure",
    logo: null,
    siteLabel: null,
    kickoffAt: null,
  });
  const gasparilla = bowlGame({
    id: "game-gasparilla",
    name: "Gasparilla Bowl",
    slug: "gasparilla",
    kickoffAt: new Date("2026-12-20T17:00:00Z"),
    kickoffTimeTba: true,
  });
  return [
    {
      game: citrus,
      a: bowlPick(citrus.id, "a", bowlTeam("Alabama", { image: { id: "x" } })),
      b: bowlPick(
        citrus.id,
        "b",
        bowlTeam("Rice", { slug: null }),
        bowlTeam("Kansas St"),
      ),
    },
    {
      game: cure,
      a: null,
      b: bowlPick(cure.id, "b", bowlTeam("Tulane")),
    },
    { game: gasparilla, a: null, b: null },
  ];
}

export const jane: BowlAuthor = {
  id: "author-jane",
  name: "Jane Doe",
  slug: "jane-doe",
  image: null,
};

export function bowlSummary(
  overrides: Partial<BowlProjectionSummary> = {},
): BowlProjectionSummary {
  return {
    id: "projection-14",
    kind: "projection",
    status: "published",
    sportId: "sport-football",
    sportSlug: "football",
    seasonId: "season-2026",
    year: 2026,
    weekId: "week-14",
    weekNumber: 14,
    authorSanityId: jane.id,
    createdByUserId: "user-jane",
    articleUrl: null,
    publicNote: null,
    publishedAt: new Date("2026-12-01T15:00:00Z"),
    updatedAt: new Date("2026-12-01T15:00:00Z"),
    ...overrides,
  };
}

export function bowlEdition(overrides: Partial<BowlEdition> = {}): BowlEdition {
  return { ...bowlSummary(), author: jane, ...overrides };
}

export const officialEdition = (): BowlEdition =>
  bowlEdition({
    id: "official",
    kind: "official",
    weekId: null,
    weekNumber: null,
    authorSanityId: null,
    author: null,
  });

export function bowlModel(
  overrides: Partial<BowlPageModel> = {},
): BowlPageModel {
  const edition = bowlEdition();
  return {
    edition,
    matchups: bowlMatchups(),
    editions: [officialEdition(), edition],
    seasons: [2026, 2025],
    changes: null,
    ...overrides,
  };
}
