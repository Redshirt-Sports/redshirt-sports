"use server";

import { auth } from "@redshirt-sports/auth/server";
import {
  createHighSchool,
  mergeHighSchoolGroup,
  PortalWriteError,
  resolvePortalActor,
  searchHighSchools,
  updateHighSchool,
} from "@redshirt-sports/db/queries";
import * as Sentry from "@sentry/nextjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireArea } from "@/lib/access";

export type HighSchoolActionResult =
  | {
      ok: true;
      message: string;
      school?: {
        id: number;
        name: string;
        city: string | null;
        state: string | null;
      };
    }
  | { ok: false; message: string };

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((value) => value || null);

const highSchoolSchema = z.object({
  name: z.string().trim().min(1, "Required.").max(120),
  city: optionalText(80),
  state: optionalText(40),
});

const positiveId = z.coerce.number().int().positive();

const mergeSchema = z.object({
  intoId: positiveId,
  fromIds: z.array(positiveId).min(1).max(50),
});

async function actorId() {
  const { userId } = await auth();
  return resolvePortalActor(userId);
}

function invalid(error: z.ZodError): HighSchoolActionResult {
  const issue = error.issues[0];
  const field = issue?.path.join(".");
  return {
    ok: false,
    message: issue
      ? `${field ? `${field}: ` : ""}${issue.message}`
      : "Check the form.",
  };
}

function failure(error: unknown): HighSchoolActionResult {
  if (error instanceof PortalWriteError) {
    return { ok: false, message: error.message };
  }
  Sentry.captureException(error, { tags: { area: "portal-admin" } });
  return { ok: false, message: "Couldn't save. The error was reported." };
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

function refreshHighSchools() {
  for (const desk of ["/portal", "/recruiting"]) {
    // The list, its duplicates, and (after a rename or merge) the names on
    // player pages.
    revalidatePath(desk, "layout");
  }
}

/** High schools on the list matching what was typed, for the pickers. */
export async function findHighSchools(query: string) {
  await requireArea("portal", "recruiting");
  return searchHighSchools(String(query).slice(0, 80));
}

export async function createHighSchoolAction(
  input: unknown,
): Promise<HighSchoolActionResult> {
  await requireArea("portal", "recruiting");
  const parsed = highSchoolSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const school = await createHighSchool(parsed.data);
    refreshHighSchools();
    return { ok: true, message: `Added ${school.name}.`, school };
  } catch (error) {
    return failure(error);
  }
}

export async function saveHighSchool(input: {
  id: unknown;
  school: unknown;
}): Promise<HighSchoolActionResult> {
  await requireArea("portal", "recruiting");
  const id = positiveId.safeParse(input.id);
  if (!id.success) return invalid(id.error);
  const parsed = highSchoolSchema.safeParse(input.school);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const { players, ...school } = await updateHighSchool({
      ...parsed.data,
      id: id.data,
      actorUserId: await actorId(),
    });
    refreshHighSchools();
    return {
      ok: true,
      message:
        players > 0
          ? `Saved. ${plural(players, "player")} updated; push to publish.`
          : "Saved.",
      school,
    };
  } catch (error) {
    return failure(error);
  }
}

/**
 * Fold one or more duplicates into the school to keep. Their players move
 * over and take its name, and they come off the list.
 */
export async function mergeHighSchoolsAction(
  input: unknown,
): Promise<HighSchoolActionResult> {
  await requireArea("portal", "recruiting");
  const parsed = mergeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const merged = await mergeHighSchoolGroup({
      ...parsed.data,
      actorUserId: await actorId(),
    });
    refreshHighSchools();
    return {
      ok: true,
      message: `Merged ${plural(merged.removed, "school")} into ${merged.name}. ${plural(merged.moved, "player")} moved.`,
    };
  } catch (error) {
    return failure(error);
  }
}
