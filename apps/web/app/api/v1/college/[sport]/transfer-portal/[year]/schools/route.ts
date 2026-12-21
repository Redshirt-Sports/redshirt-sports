import {
  trackerOptions,
  trackerSchoolsGet,
} from "@/features/portal/tracker-api";

/** The schools in one sport's transfer portal cycle, for the tracker's school filter. */
export const GET = trackerSchoolsGet("transfer");
export const OPTIONS = trackerOptions;
