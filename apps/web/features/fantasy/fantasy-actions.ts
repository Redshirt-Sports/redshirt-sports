"use server";

import { auth, currentUser } from "@redshirt-sports/auth/server";
import {
  createLeague,
  FantasyError,
  getFantasySeason,
  joinLeague,
  lockLeague,
  saveLineup,
} from "@redshirt-sports/db/fantasy";
import {
  createUser,
  getSportIdBySlug,
  getUserDisplayFields,
} from "@redshirt-sports/db/queries";
import {
  DEFAULT_LEAGUE_SETTINGS,
  leagueNameSchema,
  leagueSettingsSchema,
  teamNameSchema,
} from "@redshirt-sports/fantasy/league";
import { LINEUP_SLOTS, type LineupSlot } from "@redshirt-sports/fantasy/roster";
import * as Sentry from "@sentry/nextjs";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FantasyFormState } from "@/features/fantasy/fantasy-format";

const createLeagueSchema = z.object({
  name: leagueNameSchema,
  teamName: teamNameSchema,
  settings: leagueSettingsSchema,
});

const SERVER_ERROR: FantasyFormState = {
  status: "error",
  message: "Something went wrong. Try again in a minute.",
};

function text(formData: FormData, name: string, max = 200) {
  const value = formData.get(name);
  return typeof value === "string" ? value.slice(0, max) : "";
}

async function signedInUser() {
  const { userId } = await auth.protect();
  // League rows point at users_table. The Clerk webhook normally adds the
  // row; if it hasn't landed yet, add it here so the first league still works.
  if (!(await getUserDisplayFields(userId))) {
    const user = await currentUser();
    await createUser({
      id: userId,
      firstName: user?.firstName ?? "",
      lastName: user?.lastName ?? "",
    });
  }
  return userId;
}

/** A rule the user broke becomes a message; anything else goes to Sentry. */
function failure(error: unknown): FantasyFormState {
  if (error instanceof FantasyError) {
    return { status: "error", message: error.message };
  }
  Sentry.captureException(error);
  return SERVER_ERROR;
}

export async function createLeagueAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const form = createLeagueSchema.safeParse({
    name: text(formData, "name"),
    teamName: text(formData, "teamName"),
    settings: {
      ...DEFAULT_LEAGUE_SETTINGS,
      teamCount: Number(text(formData, "teamCount", 4)),
      scoringPreset: text(formData, "scoringPreset", 20),
      playoffTeams: Number(text(formData, "playoffTeams", 4)),
    },
  });
  if (!form.success) {
    return { status: "error", message: form.error.issues[0]!.message };
  }
  const { name, teamName, settings } = form.data;

  let leagueId: string;
  try {
    const userId = await signedInUser();
    const sportId = await getSportIdBySlug("football");
    const season = sportId ? await getFantasySeason(sportId) : null;
    if (!season) {
      return { status: "error", message: "There's no season to play yet." };
    }
    ({ leagueId } = await createLeague({
      userId,
      seasonId: season.id,
      name,
      teamName,
      settings,
    }));
  } catch (error) {
    return failure(error);
  }
  redirect(`/fantasy/leagues/${leagueId}`);
}

export async function joinLeagueAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const inviteCode = text(formData, "inviteCode", 20).trim();
  const teamName = teamNameSchema.safeParse(text(formData, "teamName"));
  if (!inviteCode) {
    return { status: "error", message: "Enter the invite code you were sent." };
  }
  if (!teamName.success) {
    return {
      status: "error",
      message: teamName.error.issues[0]!.message,
    };
  }

  let leagueId: string;
  try {
    const userId = await signedInUser();
    ({ leagueId } = await joinLeague({
      userId,
      inviteCode,
      teamName: teamName.data,
    }));
  } catch (error) {
    return failure(error);
  }
  redirect(`/fantasy/leagues/${leagueId}`);
}

export async function lockLeagueAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const leagueId = text(formData, "leagueId", 64);
  try {
    const { userId } = await auth.protect();
    const { firstWeek, lastRegularWeek } = await lockLeague({
      leagueId,
      userId,
      now: new Date(),
    });
    refresh();
    return {
      status: "saved",
      message: `Locked. The regular season runs weeks ${firstWeek}–${lastRegularWeek}.`,
    };
  } catch (error) {
    return failure(error);
  }
}

const SLOT_SET = new Set<string>(LINEUP_SLOTS);

export async function saveLineupAction(
  _previous: FantasyFormState,
  formData: FormData,
): Promise<FantasyFormState> {
  const teamId = text(formData, "teamId", 64);
  const fantasyWeekId = text(formData, "fantasyWeekId", 64);
  const entries: { athleteId: string; slot: LineupSlot }[] = [];
  for (const [key, value] of formData) {
    if (!key.startsWith("slot:")) continue;
    const slot = String(value);
    if (!SLOT_SET.has(slot)) {
      return { status: "error", message: "Pick a slot for every player." };
    }
    entries.push({ athleteId: key.slice(5), slot: slot as LineupSlot });
  }
  try {
    const { userId } = await auth.protect();
    await saveLineup({
      teamId,
      userId,
      fantasyWeekId,
      entries,
      now: new Date(),
    });
  } catch (error) {
    return failure(error);
  }
  refresh();
  return { status: "saved", message: "Lineup saved." };
}
