import { client } from "@redshirt-sports/sanity/client";

/** Plain client fetch: admin pages and actions aren't `"use cache"`. */
export const bowlsSanity = client.withConfig({
  useCdn: false,
  perspective: "published",
  stega: false,
});

/** The sport bowl projections cover. */
export const BOWL_SPORT = "football";

/**
 * Who may change a projection: admins any; staff with the bowls role only
 * the projections they made. The official lineup is admins' alone.
 */
export function canEditBowlProjection(
  access: { userId: string; isAdmin: boolean },
  projection: { kind: string; createdByUserId: string | null },
) {
  if (access.isAdmin) return true;
  return (
    projection.kind === "projection" &&
    projection.createdByUserId === access.userId
  );
}

/** A Sanity image from a query, reduced to the shape `schools.image` stores. */
export function storedLogo(
  logo: {
    id?: string | null;
    alt?: string | null;
    width?: number | null;
    height?: number | null;
    hotspot?: unknown;
    crop?: unknown;
  } | null,
) {
  if (!logo?.id) return null;
  return {
    id: logo.id,
    alt: logo.alt ?? null,
    width: logo.width ?? null,
    height: logo.height ?? null,
    hotspot: logo.hotspot ?? null,
    crop: logo.crop ?? null,
  };
}
