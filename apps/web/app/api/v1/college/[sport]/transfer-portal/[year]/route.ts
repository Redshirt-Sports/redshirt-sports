import { trackerGet, trackerOptions } from "@/lib/tracker-api";

/** One page of a sport's transfer portal tracker for one cycle. */
export const GET = trackerGet("transfer");
export const OPTIONS = trackerOptions;
