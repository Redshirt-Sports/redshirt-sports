import { trackerGet, trackerOptions } from "@/features/portal/tracker-api";

/** One page of a sport's high school recruiting tracker for one class. */
export const GET = trackerGet("high_school");
export const OPTIONS = trackerOptions;
