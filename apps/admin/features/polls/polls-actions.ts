"use server";

import { clerkClient } from "@redshirt-sports/auth/server";
import {
  assignVoterToPoll,
  createPoll,
  excuseBallotAhead,
  reinstateLockedOutVoter,
  removeAdvanceExcuse,
  revokeVoterFromPoll,
  setMissedBallotExcused,
  setUserIsVoter,
  updatePoll,
} from "@redshirt-sports/db/queries";
import { revalidatePath } from "next/cache";

import { requireArea } from "@/lib/access";

// ---------- Polls ----------

export async function createPollAction({
  sportId,
  slug,
  name,
  isActive,
}: {
  sportId: string;
  slug: string;
  name: string;
  isActive?: boolean;
}) {
  await requireArea("admin");
  const created = await createPoll({ sportId, slug, name, isActive });
  revalidatePath("/polls");
  revalidatePath("/rankings");
  revalidatePath("/voters");
  revalidatePath("/");
  return created;
}

export async function updatePollAction({
  id,
  slug,
  name,
  isActive,
  autoPublish,
}: {
  id: string;
  slug?: string;
  name?: string;
  isActive?: boolean;
  autoPublish?: boolean;
}) {
  await requireArea("admin");
  const updated = await updatePoll({ id, slug, name, isActive, autoPublish });
  revalidatePath("/polls");
  revalidatePath("/rankings");
  revalidatePath("/voters");
  revalidatePath("/");
  return updated;
}

// ---------- Voters ----------

export async function setVoterCredential({
  userId,
  isVoter,
}: {
  userId: string;
  isVoter: boolean;
}) {
  await requireArea("admin");
  if (!userId) throw new Error("userId is required");

  const client = await clerkClient();
  await client.users.updateUserMetadata(userId, {
    publicMetadata: { isVoter },
  });
  await setUserIsVoter({ userId, isVoter });
  revalidatePath("/voters");
}

export async function setPollAssignment({
  pollId,
  userId,
  assigned,
}: {
  pollId: string;
  userId: string;
  assigned: boolean;
}) {
  await requireArea("admin");
  if (!pollId || !userId) {
    throw new Error("pollId and userId are required");
  }

  if (assigned) {
    await assignVoterToPoll({ pollId, userId });
  } else {
    await revokeVoterFromPoll({ pollId, userId });
  }
  revalidatePath("/voters");
}

// ---------- Attendance ----------

export async function excuseMissedBallot({
  id,
  excused,
  note,
}: {
  id: string;
  excused: boolean;
  note?: string;
}) {
  await requireArea("admin");
  if (!id) throw new Error("id is required");
  await setMissedBallotExcused({ id, excused, note });
  revalidatePath("/");
}

export async function reinstateVoter({
  pollId,
  userId,
}: {
  pollId: string;
  userId: string;
}) {
  await requireArea("admin");
  if (!pollId || !userId) throw new Error("pollId and userId are required");
  await reinstateLockedOutVoter({ pollId, userId });
  revalidatePath("/");
  revalidatePath("/voters");
}

export async function excuseAhead({
  pollId,
  userId,
  weekId,
  note,
}: {
  pollId: string;
  userId: string;
  weekId: string;
  note?: string;
}) {
  await requireArea("admin");
  if (!pollId || !userId || !weekId) {
    throw new Error("pollId, userId, and weekId are required");
  }
  await excuseBallotAhead({ pollId, userId, weekId, note });
  revalidatePath("/");
}

export async function removeExcuseAhead({ id }: { id: string }) {
  await requireArea("admin");
  if (!id) throw new Error("id is required");
  await removeAdvanceExcuse({ id });
  revalidatePath("/");
}
