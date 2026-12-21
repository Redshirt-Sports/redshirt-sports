"use server";

import { auth } from "@redshirt-sports/auth/server";
import {
  makeDraftPick,
  moveQueuedAthlete,
  queueAthlete,
  scheduleDraft,
  setAutodraft,
  unqueueAthlete,
} from "@redshirt-sports/db/fantasy";
import { refresh } from "next/cache";

import { failure, text } from "@/features/fantasy/fantasy-action-helpers";
import type { FantasyFormState } from "@/features/fantasy/fantasy-format";

async function run(
  work: (userId: string) => Promise<unknown>,
  message: string,
): Promise<FantasyFormState> {
  try {
    const { userId } = await auth.protect();
    await work(userId);
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { status: "saved", message };
}

export async function scheduleDraftAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const leagueId = text(formData, "leagueId", 64);
  const now = new Date();
  const startNow = text(formData, "startNow", 8) === "true";
  const startsAt = startNow ? now : new Date(text(formData, "startsAt", 40));
  if (Number.isNaN(startsAt.getTime())) {
    return { status: "error", message: "Pick a date and time." };
  }
  return run(
    (userId) => scheduleDraft({ leagueId, userId, startsAt, now }),
    startNow ? "The draft is live." : "Draft time saved.",
  );
}

export async function draftPickAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  return run(
    (userId) =>
      makeDraftPick({
        leagueId: text(formData, "leagueId", 64),
        athleteId: text(formData, "athleteId", 64),
        userId,
        now: new Date(),
      }),
    "Picked.",
  );
}

export async function autodraftAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const on = text(formData, "on", 8) === "true";
  return run(
    (userId) =>
      setAutodraft({
        leagueId: text(formData, "leagueId", 64),
        userId,
        on,
        now: new Date(),
      }),
    on ? "Autodraft is on." : "Autodraft is off.",
  );
}

export async function queueAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const input = {
    leagueId: text(formData, "leagueId", 64),
    athleteId: text(formData, "athleteId", 64),
  };
  const op = text(formData, "op", 8);
  return run(async (userId) => {
    if (op === "add") await queueAthlete({ ...input, userId });
    else if (op === "remove") await unqueueAthlete({ ...input, userId });
    else {
      await moveQueuedAthlete({
        ...input,
        userId,
        direction: op === "up" ? -1 : 1,
      });
    }
  }, "Queue updated.");
}
