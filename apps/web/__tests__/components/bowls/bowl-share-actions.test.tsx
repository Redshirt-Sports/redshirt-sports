import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";

import { bowlMatchups } from "@/__tests__/helpers/bowl-fixtures";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  captureImage: vi.fn(),
  downloadBlob: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  frameDetached: false,
}));

vi.mock("@redshirt-sports/analytics", () => ({
  analytics: { capture: mocks.capture },
}));
vi.mock("@redshirt-sports/ui/components/toast", () => ({
  toast: { error: mocks.toastError, success: mocks.toastSuccess },
}));
vi.mock("@/features/brackets/bracket-capture", () => ({
  captureBracketImage: mocks.captureImage,
}));
vi.mock("@/lib/download-blob", () => ({ downloadBlob: mocks.downloadBlob }));
vi.mock("@/components/sanity-image", () => ({
  __esModule: true,
  default: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));
vi.mock(
  "@/features/bowls/components/bowl-export-frame",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("@/features/bowls/components/bowl-export-frame")
      >();
    return {
      BowlExportFrame: (
        props: Parameters<typeof original.BowlExportFrame>[0],
      ): ReactNode =>
        mocks.frameDetached ? null : <original.BowlExportFrame {...props} />,
    };
  },
);

import { BowlShareActions } from "@/features/bowls/components/bowl-share-actions";

function renderActions() {
  return render(
    <BowlShareActions
      matchups={bowlMatchups()}
      title="2026 Bowl Projections After Week 14"
      subtitle="By Jane Doe"
      filename="redshirt-sports-bowls-2026-week-14"
      logo={undefined}
    />,
  );
}

describe("BowlShareActions", () => {
  const originalShare = navigator.share;
  const originalClipboard = navigator.clipboard;

  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      if (typeof mock === "function") mock.mockReset();
    }
    mocks.frameDetached = false;
    window.history.replaceState(
      null,
      "",
      "/college/football/bowls/2026?from=nav",
    );
  });

  afterEach(() => {
    Object.defineProperty(navigator, "share", {
      value: originalShare,
      configurable: true,
    });
    Object.defineProperty(navigator, "clipboard", {
      value: originalClipboard,
      configurable: true,
    });
  });

  it("mounts the frame only while saving an image", async () => {
    const png = new Blob(["png"]);
    let captured: Element | null = null;
    mocks.captureImage.mockImplementation(async (node: Element) => {
      captured = node;
      return png;
    });
    renderActions();
    expect(screen.queryByText("By Jane Doe")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Save image" }));

    await waitFor(() =>
      expect(mocks.downloadBlob).toHaveBeenCalledWith(
        png,
        "redshirt-sports-bowls-2026-week-14.png",
      ),
    );
    expect(captured).toHaveTextContent("By Jane Doe");
    expect(mocks.capture).toHaveBeenCalledWith("bowl_projection_exported", {
      filename: "redshirt-sports-bowls-2026-week-14",
    });
    await waitFor(() => expect(screen.queryByText("By Jane Doe")).toBeNull());
  });

  it("says so when the image can't be made", async () => {
    mocks.captureImage.mockRejectedValue(new Error("canvas"));
    renderActions();
    await userEvent.click(screen.getByRole("button", { name: "Save image" }));
    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith(
        "Couldn't make the image. Please try again.",
      ),
    );
  });

  it("fails cleanly if the frame never mounts", async () => {
    mocks.frameDetached = true;
    renderActions();
    await userEvent.click(screen.getByRole("button", { name: "Save image" }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.captureImage).not.toHaveBeenCalled();
  });

  it("opens the share sheet with the page link", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      value: share,
      configurable: true,
    });
    renderActions();
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(share).toHaveBeenCalledWith({
      title: "2026 Bowl Projections After Week 14",
      url: `${window.location.origin}/college/football/bowls/2026`,
    });
    expect(mocks.capture).toHaveBeenCalledWith("bowl_projection_shared", {
      method: "native",
    });
  });

  it("stays quiet when the share sheet is closed", async () => {
    Object.defineProperty(navigator, "share", {
      value: vi.fn().mockRejectedValue(new Error("AbortError")),
      configurable: true,
    });
    renderActions();
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalled();
  });

  it("copies the link without a share sheet, and says when it can't", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", {
      value: undefined,
      configurable: true,
    });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderActions();
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/college/football/bowls/2026`,
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Link copied");
    expect(mocks.capture).toHaveBeenCalledWith("bowl_projection_shared", {
      method: "copy",
    });

    writeText.mockRejectedValue(new Error("denied"));
    await userEvent.click(screen.getByRole("button", { name: "Share" }));
    expect(mocks.toastError).toHaveBeenCalledWith("Couldn't copy the link.");
  });
});
