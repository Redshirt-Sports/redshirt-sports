import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  BowlInputError: class BowlInputError extends Error {},
  createBowlProjection: vi.fn(),
  deleteDraftBowlProjection: vi.fn(),
  getBowlProjectionSummary: vi.fn(),
  setBowlPick: vi.fn(),
  setBowlProjectionStatus: vi.fn(),
  updateBowlProjectionDetails: vi.fn(),
}));
const { access, mockAfter, mockRevalidateWeb } = vi.hoisted(() => ({
  access: { userId: "writer_1", isAdmin: false },
  mockAfter: vi.fn((callback: () => unknown) => callback()),
  mockRevalidateWeb: vi.fn(),
}));

vi.mock("@redshirt-sports/db/queries", () => db);
vi.mock("@redshirt-sports/sanity/client", () => ({
  client: { withConfig: () => ({}) },
}));
vi.mock("@/lib/access", () => ({
  requireArea: vi.fn(async () => ({
    ...access,
    roles: ["postseason"],
    areas: new Set(["brackets", "bowls"]),
  })),
}));
vi.mock("@/features/bowls/bowls", async () => {
  const actual = await vi.importActual<typeof import("@/features/bowls/bowls")>(
    "@/features/bowls/bowls",
  );
  return { canEditBowlProjection: actual.canEditBowlProjection };
});
vi.mock("@/features/bowls/revalidate-web-bowls", () => ({
  revalidateWebBowlsCache: mockRevalidateWeb,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: mockAfter }));

import {
  createBowlProjectionAction,
  deleteBowlProjectionAction,
  saveBowlDetailsAction,
  saveBowlPickAction,
  setBowlStatusAction,
} from "@/features/bowls/bowls-actions";

function summary(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    kind: "projection",
    status: "published",
    sportSlug: "football",
    year: 2026,
    createdByUserId: "writer_1",
    ...overrides,
  };
}

const pick = {
  projectionId: "p1",
  seasonGameId: "g1",
  side: "a" as const,
  schoolId: "rice",
  replacesSchoolId: "kstate",
};

describe("bowl projection actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    access.userId = "writer_1";
    access.isAdmin = false;
    db.getBowlProjectionSummary.mockResolvedValue(summary());
    db.setBowlPick.mockResolvedValue({ swappedWith: null });
  });

  it("lets a writer change their own projection and expires its pages", async () => {
    await expect(saveBowlPickAction(pick)).resolves.toEqual({
      ok: true,
      message: "Saved",
    });
    expect(db.setBowlPick).toHaveBeenCalledWith(pick);
    expect(mockRevalidateWeb).toHaveBeenCalledWith({
      sportSlug: "football",
      year: 2026,
      projectionId: "p1",
    });
  });

  it("drops a replacement when the side is cleared and reports swaps", async () => {
    db.setBowlPick.mockResolvedValue({ swappedWith: "g2" });
    await expect(
      saveBowlPickAction({ ...pick, schoolId: null }),
    ).resolves.toMatchObject({ message: "Swapped with another bowl" });
    expect(db.setBowlPick).toHaveBeenCalledWith({
      ...pick,
      schoolId: null,
      replacesSchoolId: null,
    });
  });

  it("skips the web cache while a projection is a draft", async () => {
    db.getBowlProjectionSummary.mockResolvedValue(summary({ status: "draft" }));
    await saveBowlDetailsAction({
      projectionId: "p1",
      articleUrl: " https://x.test/a ",
      publicNote: "  ",
    });
    expect(db.updateBowlProjectionDetails).toHaveBeenCalledWith({
      projectionId: "p1",
      articleUrl: "https://x.test/a",
      publicNote: null,
    });
    expect(mockRevalidateWeb).not.toHaveBeenCalled();
  });

  it("refuses another writer's projection", async () => {
    db.getBowlProjectionSummary.mockResolvedValue(
      summary({ createdByUserId: "writer_2" }),
    );
    await expect(saveBowlPickAction(pick)).resolves.toEqual({
      ok: false,
      message: "You can only change your own projections",
    });
    expect(db.setBowlPick).not.toHaveBeenCalled();
  });

  it("keeps the official lineup to admins", async () => {
    db.getBowlProjectionSummary.mockResolvedValue(
      summary({ kind: "official", createdByUserId: "writer_1" }),
    );
    await expect(
      setBowlStatusAction({ projectionId: "p1", status: "draft" }),
    ).resolves.toEqual({
      ok: false,
      message: "Only an admin can change the official lineup",
    });
    await expect(
      createBowlProjectionAction({
        seasonId: "s",
        kind: "official",
        weekId: null,
        authorSanityId: null,
        copyFrom: null,
      }),
    ).resolves.toMatchObject({ ok: false });
    expect(db.createBowlProjection).not.toHaveBeenCalled();

    access.isAdmin = true;
    access.userId = "admin_1";
    await expect(
      setBowlStatusAction({ projectionId: "p1", status: "published" }),
    ).resolves.toEqual({ ok: true, message: "Published" });
    expect(db.setBowlProjectionStatus).toHaveBeenCalledWith({
      projectionId: "p1",
      status: "published",
      userId: "admin_1",
    });
  });

  it("records who made a projection", async () => {
    db.createBowlProjection.mockResolvedValue("p9");
    const input = {
      seasonId: "s",
      kind: "projection" as const,
      weekId: "w14",
      authorSanityId: "author-1",
      copyFrom: "p1",
    };
    await expect(createBowlProjectionAction(input)).resolves.toEqual({
      ok: true,
      message: "Projection created",
      projectionId: "p9",
    });
    expect(db.createBowlProjection).toHaveBeenCalledWith({
      ...input,
      createdByUserId: "writer_1",
    });
  });

  it("shows input errors and hides unexpected ones", async () => {
    db.createBowlProjection.mockRejectedValueOnce(
      new db.BowlInputError(
        "That writer already has a projection for that week",
      ),
    );
    const input = {
      seasonId: "s",
      kind: "projection" as const,
      weekId: "w14",
      authorSanityId: "author-1",
      copyFrom: null,
    };
    await expect(createBowlProjectionAction(input)).resolves.toEqual({
      ok: false,
      message: "That writer already has a projection for that week",
    });

    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    db.deleteDraftBowlProjection.mockRejectedValueOnce(new Error("db down"));
    await expect(deleteBowlProjectionAction("p1")).resolves.toEqual({
      ok: false,
      message: "Saving the projection failed.",
    });
    error.mockRestore();
  });

  it("deletes a missing projection with a readable error", async () => {
    db.getBowlProjectionSummary.mockResolvedValue(null);
    await expect(deleteBowlProjectionAction("gone")).resolves.toEqual({
      ok: false,
      message: "Projection not found",
    });
  });
});
