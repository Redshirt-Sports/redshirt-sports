import { NextResponse } from "next/server";

import {
  bowlEditionLabel,
  getBowlAuthors,
  getCachedAllPublishedBowls,
} from "@/features/bowls/bowls-queries";

/**
 * Published bowl projections, for the Studio's bowl projection embed picker:
 * the embed stores the id, and only published projections render. Open and
 * CORS-enabled like the game search; the list comes from the cache.
 */
const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

export type BowlProjectionOption = {
  id: string;
  /** "2026 · Week 15 projection · Jane Doe" or "2026 · Official lineup". */
  label: string;
};

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: HEADERS });
}

export async function GET() {
  // Newest season first; in each, the official lineup, then newest week.
  const rows = await getCachedAllPublishedBowls();
  const authors = await getBowlAuthors(rows.map((row) => row.authorSanityId));
  const projections: BowlProjectionOption[] = rows.map((row) => ({
    id: row.id,
    label: `${row.year} · ${bowlEditionLabel({
      ...row,
      author: row.authorSanityId
        ? (authors.get(row.authorSanityId) ?? null)
        : null,
    })}`,
  }));
  return NextResponse.json(
    { projections },
    {
      headers: {
        ...HEADERS,
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
      },
    },
  );
}
