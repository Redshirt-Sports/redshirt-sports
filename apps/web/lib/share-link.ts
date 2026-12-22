import { toast } from "@redshirt-sports/ui/components/toast";

type ShareNavigator = {
  share?: Navigator["share"];
  clipboard?: Pick<Clipboard, "writeText"> | null;
};

/**
 * Opens the device's share sheet, or copies the link where there isn't one.
 * Closing the sheet is a choice, so it does nothing more; copying says so,
 * because nothing else on the page changes.
 */
export async function shareLink({
  url,
  title,
  navigator: nav = globalThis.navigator,
}: {
  url: string;
  title: string;
  navigator?: ShareNavigator;
}) {
  if (typeof nav.share === "function") {
    try {
      await nav.share({ url, title });
      return;
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      // The sheet itself failed: copy the link instead.
    }
  }
  try {
    if (!nav.clipboard) throw new Error("No clipboard");
    await nav.clipboard.writeText(url);
    toast.success("Link copied");
  } catch {
    toast.error("Couldn't copy the link.");
  }
}
