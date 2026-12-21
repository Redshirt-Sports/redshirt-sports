import {
  trackerOptions,
  trackerSchoolsGet,
} from "@/features/portal/tracker-api";

/** The schools in one sport's recruiting class, for the tracker's school filter. */
export const GET = trackerSchoolsGet("high_school");
export const OPTIONS = trackerOptions;
