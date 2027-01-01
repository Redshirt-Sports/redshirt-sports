import type {
  HeldReason,
  SkippedReason,
  SkippedSchool,
} from "@redshirt-sports/db/high-schools";

/** The biggest CSV read, unzipped. Every US high school is about 6 MB. */
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;
/** The biggest upload, zipped: what the server takes, with room for the form. */
export const MAX_UPLOAD_BYTES = 3.9 * 1024 * 1024;
/** Most rows of each kind a preview lists. The counts are always complete. */
export const IMPORT_ROWS_SHOWN = 500;

interface Place {
  name: string;
  city: string | null;
  state: string | null;
}

/** A school on the list that might be one in the file, but not for certain. */
export interface HeldImport {
  listed: Place & { id: number };
  reason: HeldReason;
  candidates: Place[];
  /** How many more it could be. */
  more: number;
}

export type HighSchoolImportPreview = {
  ok: true;
  added: number;
  filled: number;
  matched: number;
  notInFile: number;
  heldCount: number;
  held: HeldImport[];
  skippedCount: number;
  skipped: SkippedSchool[];
};

export type HighSchoolImportResult =
  HighSchoolImportPreview | { ok: false; message: string };

export const HELD_LABEL: Record<HeldReason, string> = {
  other_town: "Same name, different town",
  several: "Could be more than one",
  similar_name: "Similar name, same town",
};

export const SKIPPED_LABEL: Record<SkippedReason, string> = {
  no_us_town: "No US city and state",
  not_a_high_school: "Not a high school",
  extra_team: "Extra team of a school in the file",
  repeated: "In the file twice",
};

/** The file, zipped for upload. */
export async function zipCsv(file: File): Promise<Blob> {
  const zipped = file.stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(zipped).blob();
}
