import "server-only";

import {
  PLAYER_SUBMISSION_STATUSES,
  RECRUITMENT_STATUSES,
} from "@redshirt-sports/db/portal";
import {
  countPlayerSubmissionsByStatus,
  countPortalPlayers,
  getHighSchool,
  getPlayerSubmission,
  getPortalPendingSummary,
  getPortalPlayer,
  listDuplicateCandidates,
  listPlayerExternalIds,
  listPlayerSubmissions,
  listPortalPlayers,
  listPortalSports,
  listStagedRecruitments,
  previewMerge,
  previewMergeIdConflicts,
} from "@redshirt-sports/db/queries";
import { z } from "zod";

import { deskArea, requireArea } from "@/lib/access";

// Every read is behind a desk and must show the latest save, so none is
// cached: pages stream them inside Suspense.

const positiveId = z.coerce.number().int().positive();

const PORTAL_DESK_PAGE_SIZE = 50;

// URL values: anything unreadable means "no filter", never an error.
const deskFiltersSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  pending: z
    .literal("1")
    .transform(() => true)
    .optional()
    .catch(undefined),
  sport: z.string().trim().min(1).max(64).optional().catch(undefined),
  status: z.enum(RECRUITMENT_STATUSES).optional().catch(undefined),
  cycle: z.coerce
    .number()
    .int()
    .min(2000)
    .max(2100)
    .optional()
    .catch(undefined),
  show: z.enum(["visible", "hidden"]).optional().catch(undefined),
  highSchool: z.coerce.number().int().positive().optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

/** The desk's URL search params, as read by the list. */
export type PortalDeskFilters = z.infer<typeof deskFiltersSchema>;

/**
 * A desk's player list: one page, with the total for page numbers. `input` is
 * the page's search params (`q`, `pending`, `sport`, `status`, `cycle`,
 * `show`, `highSchool`, `page`).
 */
export async function getPortalDesk(
  input: Record<string, unknown> & { kind?: "transfer" | "high_school" },
) {
  const { kind } = input;
  if (kind) await requireArea(deskArea(kind));
  else await requireArea("portal", "recruiting");
  const filters = deskFiltersSchema.parse(input);
  const query = {
    kind,
    search: filters.q || undefined,
    pendingOnly: filters.pending,
    sportId: filters.sport,
    status: filters.status,
    cycleYear: filters.cycle,
    visibility: filters.show,
    highSchoolId: filters.highSchool,
  };
  const [sports, pending, players, total, highSchool] = await Promise.all([
    listPortalSports(),
    getPortalPendingSummary(),
    listPortalPlayers({
      ...query,
      limit: PORTAL_DESK_PAGE_SIZE,
      offset: (filters.page - 1) * PORTAL_DESK_PAGE_SIZE,
    }),
    countPortalPlayers(query),
    filters.highSchool ? getHighSchool(filters.highSchool) : null,
  ]);
  return {
    highSchool,
    sports,
    pending,
    players,
    total,
    filters,
    pageSize: PORTAL_DESK_PAGE_SIZE,
  };
}

export type PortalDesk = Awaited<ReturnType<typeof getPortalDesk>>;

/** The sports a player can be entered in, for the Add player form. */
export async function getPortalSports() {
  await requireArea("portal", "recruiting");
  return listPortalSports();
}

/** Saves waiting for Push to site, for the home page. */
export async function getPortalPending() {
  await requireArea("portal", "recruiting");
  return getPortalPendingSummary();
}

export async function getPortalPlayerPage(id: number) {
  await requireArea("portal", "recruiting");
  const [player, sports, pending, externalIds] = await Promise.all([
    getPortalPlayer(id),
    listPortalSports(),
    getPortalPendingSummary(),
    listPlayerExternalIds(id),
  ]);
  return player ? { player, sports, pending, externalIds } : null;
}

export type PortalPlayerPage = NonNullable<
  Awaited<ReturnType<typeof getPortalPlayerPage>>
>;

/** Players who announced before the window opened, for the Staged page. */
export async function getStagedPortal() {
  await requireArea("portal");
  const [staged, pending] = await Promise.all([
    listStagedRecruitments(),
    getPortalPendingSummary(),
  ]);
  return { staged, pending };
}

export type StagedPortal = Awaited<ReturnType<typeof getStagedPortal>>;

/** Likely duplicates among recently added players, with a card for each player. */
export async function getDuplicateQueue() {
  await requireArea("portal");
  const pairs = await listDuplicateCandidates();
  const ids = [
    ...new Set(pairs.flatMap((pair) => [pair.playerAId, pair.playerBId])),
  ];
  const players = await listPortalPlayers({ ids, limit: ids.length });
  const byId = new Map(players.map((player) => [player.id, player]));
  return pairs.flatMap((pair) => {
    const a = byId.get(pair.playerAId);
    const b = byId.get(pair.playerBId);
    return a && b ? [{ ...pair, a, b }] : [];
  });
}

export type DuplicateQueue = Awaited<ReturnType<typeof getDuplicateQueue>>;

/** Two players side by side, and what merging either way would do. */
export async function getMergeComparison(aId: number, bId: number) {
  await requireArea("portal");
  const [a, b] = await Promise.all([
    getPortalPlayer(aId),
    getPortalPlayer(bId),
  ]);
  if (!a || !b || a.id === b.id) return null;
  const [keepA, keepB, idConflicts] = await Promise.all([
    previewMerge(a.id, b.id),
    previewMerge(b.id, a.id),
    // The same either way round: a provider where each has a different id.
    previewMergeIdConflicts(a.id, b.id),
  ]);
  return { a, b, keepA, keepB, idConflicts };
}

export type MergeComparison = NonNullable<
  Awaited<ReturnType<typeof getMergeComparison>>
>;

/** The submissions inbox: one status at a time, newest first, by page. */
export async function getSubmissionInbox(input: {
  status?: unknown;
  page?: unknown;
}) {
  await requireArea("portal");
  const status = z
    .enum(PLAYER_SUBMISSION_STATUSES)
    .catch("new")
    .parse(input.status);
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10_000)
    .catch(1)
    .parse(input.page ?? 1);
  const [list, counts] = await Promise.all([
    listPlayerSubmissions({ status, page }),
    countPlayerSubmissionsByStatus(),
  ]);
  return { status, counts, ...list };
}

export type SubmissionInbox = Awaited<ReturnType<typeof getSubmissionInbox>>;

/** One submission, to prefill the Add player form. Null when it isn't there. */
/** A reported move to start the Add player form from. Film submissions aren't new players. */
export async function getSubmissionForEntry(id: unknown) {
  await requireArea("portal");
  const parsed = positiveId.safeParse(id);
  if (!parsed.success) return null;
  const submission = await getPlayerSubmission(parsed.data);
  const payload = submission?.payload;
  return submission && payload?.type === "move"
    ? { ...submission, payload }
    : null;
}
