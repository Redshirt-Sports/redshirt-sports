"use server";

import type {
  BowlProjectionKind,
  BowlProjectionStatus,
  BowlSide,
} from "@redshirt-sports/db/bowl-projections";
import {
  BowlInputError,
  type BowlProjectionSummary,
  createBowlProjection,
  deleteDraftBowlProjection,
  getBowlProjectionSummary,
  setBowlPick,
  setBowlProjectionStatus,
  updateBowlProjectionDetails,
} from "@redshirt-sports/db/queries";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import type { ActionResult } from "@/components/searchable-picker";
import { canEditBowlProjection } from "@/features/bowls/bowls";
import { revalidateWebBowlsCache } from "@/features/bowls/revalidate-web-bowls";
import { type Access, requireArea } from "@/lib/access";

export type BowlActionResult = ActionResult & { projectionId?: string };

function failure(error: unknown): BowlActionResult {
  if (error instanceof BowlInputError) {
    return { ok: false, message: error.message };
  }
  console.error("Bowl projection action failed", error);
  return { ok: false, message: "Saving the projection failed." };
}

/** The projection, if this user may change it; throws a readable error if not. */
async function editable(
  access: Access,
  projectionId: string,
): Promise<BowlProjectionSummary> {
  const projection = await getBowlProjectionSummary(projectionId);
  if (!projection) throw new BowlInputError("Projection not found");
  if (!canEditBowlProjection(access, projection)) {
    throw new BowlInputError(
      projection.kind === "official"
        ? "Only an admin can change the official lineup"
        : "You can only change your own projections",
    );
  }
  return projection;
}

/**
 * Refresh admin, and the public site when the projection is (or just stopped
 * being) published. Drafts never render publicly, so they skip the web call.
 */
async function refresh(projectionId: string, publicChange?: boolean) {
  revalidatePath("/bowls");
  revalidatePath(`/bowls/${projectionId}`);
  const projection = await getBowlProjectionSummary(projectionId);
  if (projection && (publicChange ?? projection.status === "published")) {
    after(() =>
      revalidateWebBowlsCache({
        sportSlug: projection.sportSlug,
        year: projection.year,
        projectionId,
      }),
    );
  }
}

export async function createBowlProjectionAction(input: {
  seasonId: string;
  kind: BowlProjectionKind;
  weekId: string | null;
  authorSanityId: string | null;
  copyFrom: string | null;
}): Promise<BowlActionResult> {
  const access = await requireArea("bowls");
  if (input.kind === "official" && !access.isAdmin) {
    return {
      ok: false,
      message: "Only an admin can start the official lineup",
    };
  }
  try {
    const projectionId = await createBowlProjection({
      ...input,
      createdByUserId: access.userId,
    });
    revalidatePath("/bowls");
    return { ok: true, message: "Projection created", projectionId };
  } catch (error) {
    return failure(error);
  }
}

export async function saveBowlPickAction(input: {
  projectionId: string;
  seasonGameId: string;
  side: BowlSide;
  schoolId: string | null;
  replacesSchoolId: string | null;
}): Promise<BowlActionResult> {
  const access = await requireArea("bowls");
  try {
    await editable(access, input.projectionId);
    const { swappedWith } = await setBowlPick({
      ...input,
      replacesSchoolId: input.schoolId ? input.replacesSchoolId : null,
    });
    await refresh(input.projectionId);
    return {
      ok: true,
      message: swappedWith ? "Swapped with another bowl" : "Saved",
    };
  } catch (error) {
    return failure(error);
  }
}

export async function saveBowlDetailsAction(input: {
  projectionId: string;
  articleUrl: string;
  publicNote: string;
}): Promise<BowlActionResult> {
  const access = await requireArea("bowls");
  try {
    await editable(access, input.projectionId);
    await updateBowlProjectionDetails({
      projectionId: input.projectionId,
      articleUrl: input.articleUrl.trim() || null,
      publicNote: input.publicNote.trim() || null,
    });
    await refresh(input.projectionId);
    return { ok: true, message: "Details saved" };
  } catch (error) {
    return failure(error);
  }
}

export async function setBowlStatusAction(input: {
  projectionId: string;
  status: BowlProjectionStatus;
}): Promise<BowlActionResult> {
  const access = await requireArea("bowls");
  try {
    await editable(access, input.projectionId);
    await setBowlProjectionStatus({ ...input, userId: access.userId });
    await refresh(input.projectionId, true);
    return {
      ok: true,
      message: input.status === "published" ? "Published" : "Unpublished",
    };
  } catch (error) {
    return failure(error);
  }
}

export async function deleteBowlProjectionAction(
  projectionId: string,
): Promise<BowlActionResult> {
  const access = await requireArea("bowls");
  try {
    await editable(access, projectionId);
    await deleteDraftBowlProjection(projectionId);
    revalidatePath("/bowls");
    return { ok: true, message: "Draft deleted" };
  } catch (error) {
    return failure(error);
  }
}
