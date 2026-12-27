import { toast } from "@redshirt-sports/ui/components/toast";

import { shareLink } from "@/lib/share-link";

vi.mock("@redshirt-sports/ui/components/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const link = { url: "https://redshirtsports.com/big-game", title: "Big Game" };

describe("shareLink", () => {
  const writeText = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    writeText.mockResolvedValue(undefined);
  });

  it("uses the share sheet when there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    await shareLink({
      ...link,
      navigator: { share, clipboard: { writeText } },
    });
    expect(share).toHaveBeenCalledWith(link);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("does nothing more when the reader closes the sheet", async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException("closed", "AbortError"));
    await shareLink({
      ...link,
      navigator: { share, clipboard: { writeText } },
    });
    expect(writeText).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("copies and says so when the sheet fails or is missing", async () => {
    const share = vi.fn().mockRejectedValue(new Error("broken"));
    await shareLink({
      ...link,
      navigator: { share, clipboard: { writeText } },
    });
    await shareLink({ ...link, navigator: { clipboard: { writeText } } });
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledTimes(2);
  });

  it("says when it couldn't copy", async () => {
    vi.stubGlobal("navigator", {});
    await shareLink(link);
    vi.unstubAllGlobals();
    expect(toast.error).toHaveBeenCalledWith("Couldn't copy the link.");
  });
});
