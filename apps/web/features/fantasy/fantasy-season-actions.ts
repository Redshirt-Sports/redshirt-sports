"use server";

import { auth } from "@redshirt-sports/auth/server";
import {
  addDropAthlete,
  cancelTrade,
  cancelWaiverClaim,
  claimOffWaivers,
  proposeTrade,
  respondToTrade,
} from "@redshirt-sports/db/fantasy";
import { refresh } from "next/cache";

import {
  failure,
  text,
  texts,
} from "@/features/fantasy/fantasy-action-helpers";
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

/** An empty select or missing field means "none". */
const optional = (formData: FormData, name: string) =>
  text(formData, name, 64) || undefined;

export async function addDropAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const addAthleteId = optional(formData, "addAthleteId");
  const dropAthleteId = optional(formData, "dropAthleteId");
  return run(
    (userId) =>
      addDropAthlete({
        leagueId: text(formData, "leagueId", 64),
        userId,
        addAthleteId,
        dropAthleteId,
        now: new Date(),
      }),
    addAthleteId ? "Added to your team." : "Dropped.",
  );
}

export async function claimAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  return run(
    (userId) =>
      claimOffWaivers({
        leagueId: text(formData, "leagueId", 64),
        userId,
        addAthleteId: text(formData, "addAthleteId", 64),
        dropAthleteId: optional(formData, "dropAthleteId"),
        now: new Date(),
      }),
    "Claim in. Waivers run after this week is scored.",
  );
}

export async function cancelClaimAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  return run(
    (userId) =>
      cancelWaiverClaim({ claimId: text(formData, "claimId", 64), userId }),
    "Claim cancelled.",
  );
}

export async function proposeTradeAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  return run(
    (userId) =>
      proposeTrade({
        leagueId: text(formData, "leagueId", 64),
        userId,
        recipientTeamId: text(formData, "recipientTeamId", 64),
        giveAthleteIds: texts(formData, "give"),
        getAthleteIds: texts(formData, "get"),
        message: text(formData, "message", 280),
        now: new Date(),
      }),
    "Offer sent.",
  );
}

export async function respondTradeAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const accept = text(formData, "accept", 8) === "true";
  return run(
    (userId) =>
      respondToTrade({
        offerId: text(formData, "offerId", 64),
        userId,
        accept,
        now: new Date(),
      }),
    accept ? "Trade done." : "Offer turned down.",
  );
}

export async function cancelTradeAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  return run(
    (userId) => cancelTrade({ offerId: text(formData, "offerId", 64), userId }),
    "Offer withdrawn.",
  );
}
