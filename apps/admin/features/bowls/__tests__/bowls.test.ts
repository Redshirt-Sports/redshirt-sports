import { describe, expect, it, vi } from "vitest";

vi.mock("@redshirt-sports/sanity/client", () => ({
  client: { withConfig: () => ({}) },
}));

import { canEditBowlProjection, storedLogo } from "@/features/bowls/bowls";

describe("canEditBowlProjection", () => {
  const writer = { userId: "w1", isAdmin: false };
  const admin = { userId: "a1", isAdmin: true };

  it("lets writers edit only projections they made", () => {
    expect(
      canEditBowlProjection(writer, {
        kind: "projection",
        createdByUserId: "w1",
      }),
    ).toBe(true);
    expect(
      canEditBowlProjection(writer, {
        kind: "projection",
        createdByUserId: "w2",
      }),
    ).toBe(false);
    expect(
      canEditBowlProjection(writer, {
        kind: "projection",
        createdByUserId: null,
      }),
    ).toBe(false);
  });

  it("keeps the official lineup to admins, who can edit anything", () => {
    expect(
      canEditBowlProjection(writer, {
        kind: "official",
        createdByUserId: "w1",
      }),
    ).toBe(false);
    expect(
      canEditBowlProjection(admin, { kind: "official", createdByUserId: null }),
    ).toBe(true);
    expect(
      canEditBowlProjection(admin, {
        kind: "projection",
        createdByUserId: "w2",
      }),
    ).toBe(true);
  });
});

describe("storedLogo", () => {
  it("keeps only the image geometry the site renders", () => {
    expect(
      storedLogo({
        id: "image-abc-200x200-png",
        alt: "Citrus Bowl logo",
        width: 200,
        height: 200,
        hotspot: { x: 0.5, y: 0.5, width: 1, height: 1 },
      }),
    ).toEqual({
      id: "image-abc-200x200-png",
      alt: "Citrus Bowl logo",
      width: 200,
      height: 200,
      hotspot: { x: 0.5, y: 0.5, width: 1, height: 1 },
      crop: null,
    });
    expect(storedLogo({ id: "image-x", alt: null })).toMatchObject({
      alt: null,
      width: null,
      height: null,
      hotspot: null,
    });
  });

  it("is empty without an uploaded image", () => {
    expect(storedLogo(null)).toBeNull();
    expect(storedLogo({ alt: "No asset" })).toBeNull();
  });
});
