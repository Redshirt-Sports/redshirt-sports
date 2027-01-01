"use server";

import { gunzipSync } from "node:zlib";
import { auth } from "@redshirt-sports/auth/server";
import {
  parseCollectedHighSchools,
  planHighSchoolImport,
} from "@redshirt-sports/db/high-schools";
import {
  addDirectorySchools,
  createHighSchool,
  fillHighSchoolDetails,
  listAllHighSchools,
  mergeHighSchoolGroup,
  PortalWriteError,
  resolvePortalActor,
  searchHighSchools,
  updateHighSchool,
  vacuumHighSchools,
} from "@redshirt-sports/db/queries";
import * as Sentry from "@sentry/nextjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { plural } from "@/features/high-schools/high-schools-format";
import {
  type HighSchoolImportResult,
  IMPORT_ROWS_SHOWN,
  MAX_IMPORT_BYTES,
} from "@/features/high-schools/high-schools-import";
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

/** The CSV in an upload, or what to tell the editor is wrong with it. */
async function readImport(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof Blob)) return { problem: "Pick a CSV file." };
  let bytes: Buffer;
  try {
    bytes = gunzipSync(await file.arrayBuffer(), {
      maxOutputLength: MAX_IMPORT_BYTES,
    });
  } catch {
    return {
      problem: "Couldn't read that file. Save it as a CSV, up to 20 MB.",
    };
  }
  let csv: string;
  try {
    csv = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Excel's plain "CSV" is another encoding: "Peñitas" would read "Pe�itas".
    return {
      problem:
        "That file isn't saved as UTF-8, so accented names would come out wrong. In Excel, save it as “CSV UTF-8”, then pick it again.",
    };
  }
  try {
    return parseCollectedHighSchools(csv);
  } catch (error) {
    // The only thing it refuses: a file without the columns it needs.
    return {
      problem:
        error instanceof Error ? error.message : "Couldn't read that CSV.",
    };
  }
}

/** Work out what a file would change against the list as it is now. */
async function planImport(form: FormData) {
  const read = await readImport(form);
  if ("problem" in read) return read;
  const listed = await listAllHighSchools();
  return {
    plan: planHighSchoolImport(read.schools, listed),
    skipped: read.skipped,
  };
}

/** What importing a collected CSV would do. Saves nothing. */
export async function previewHighSchoolImport(
  form: FormData,
): Promise<HighSchoolImportResult> {
  await requireArea("portal", "recruiting");
  try {
    const planned = await planImport(form);
    if ("problem" in planned) return { ok: false, message: planned.problem };
    const { plan, skipped } = planned;
    return {
      ok: true,
      added: plan.add.length,
      filled: plan.details.length,
      matched: plan.matched,
      notInFile: plan.notFound.length,
      heldCount: plan.held.length,
      held: plan.held
        .slice(0, IMPORT_ROWS_SHOWN)
        .map(({ listed, reason, candidates }) => ({
          listed,
          reason,
          candidates: candidates
            .slice(0, 5)
            .map(({ name, city, state }) => ({ name, city, state })),
          more: Math.max(candidates.length - 5, 0),
        })),
      skippedCount: skipped.length,
      skipped: skipped.slice(0, IMPORT_ROWS_SHOWN),
    };
  } catch (error) {
    Sentry.captureException(error, { tags: { area: "portal-admin" } });
    return {
      ok: false,
      message: "Couldn't check the file. The error was reported.",
    };
  }
}

/**
 * Import a collected CSV: add the new schools, and fill in blank details on
 * the ones listed. Planned again from the file, never from what the browser
 * was shown, so importing twice adds nothing.
 */
export async function importHighSchools(
  form: FormData,
): Promise<HighSchoolActionResult> {
  await requireArea("portal", "recruiting");
  try {
    const planned = await planImport(form);
    if ("problem" in planned) return { ok: false, message: planned.problem };
    const added = await addDirectorySchools(planned.plan.add);
    const filled = await fillHighSchoolDetails(planned.plan.details);
    // The schools are saved: a failure here only leaves searches slow a while.
    await vacuumHighSchools().catch((error) => Sentry.captureException(error));
    refreshHighSchools();
    return {
      ok: true,
      message: `Added ${plural(added, "school")} and filled in details on ${filled.toLocaleString("en-US")}.`,
    };
  } catch (error) {
    return failure(error);
  }
}
