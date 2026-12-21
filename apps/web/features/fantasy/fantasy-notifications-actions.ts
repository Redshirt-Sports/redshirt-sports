"use server";

import { auth } from "@redshirt-sports/auth/server";
import { markNotificationsRead } from "@redshirt-sports/db/fantasy";
import { refresh } from "next/cache";

import { failure } from "@/features/fantasy/fantasy-action-helpers";
import type { FantasyFormState } from "@/features/fantasy/fantasy-format";

export async function markNotificationsReadAction(
  _previous: FantasyFormState,
  _formData: FormData,
): Promise<FantasyFormState> {
  try {
    const { userId } = await auth.protect();
    await markNotificationsRead({ userId, now: new Date() });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { status: "saved", message: "All caught up." };
}
