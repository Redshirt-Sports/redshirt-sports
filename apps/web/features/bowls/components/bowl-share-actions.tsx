"use client";

import { analytics } from "@redshirt-sports/analytics";
import type { BowlMatchup } from "@redshirt-sports/db/bowl-projections";
import { Button } from "@redshirt-sports/ui/components/button";
import { toast } from "@redshirt-sports/ui/components/toast";
import { Download, Loader2, Share2 } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { BowlExportFrame } from "@/features/bowls/components/bowl-export-frame";
import { captureBracketImage } from "@/features/brackets/bracket-capture";
import { downloadBlob } from "@/lib/download-blob";

/**
 * Save the projection as an image, or share its link. The image frame mounts
 * only while it is being made, so the page doesn't carry a second copy of
 * every logo.
 */
export function BowlShareActions({
  matchups,
  title,
  subtitle,
  filename,
  logo,
}: {
  matchups: BowlMatchup[];
  title: string;
  subtitle: string;
  /** Without extension. */
  filename: string;
  logo: React.ComponentProps<typeof BowlExportFrame>["logo"];
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  async function saveImage() {
    flushSync(() => setExporting(true));
    try {
      const frame = frameRef.current;
      if (!frame) throw new Error("No export frame");
      downloadBlob(await captureBracketImage(frame), `${filename}.png`);
      analytics?.capture("bowl_projection_exported", { filename });
    } catch {
      toast.error("Couldn't make the image. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  async function share() {
    const url = `${window.location.origin}${window.location.pathname}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        analytics?.capture("bowl_projection_shared", { method: "native" });
      } catch {
        // Closing the share sheet rejects; nothing to report.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
      analytics?.capture("bowl_projection_shared", { method: "copy" });
    } catch {
      toast.error("Couldn't copy the link.");
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={exporting}
          onClick={() => void saveImage()}
          title="Download every matchup as an image"
        >
          {exporting ? (
            <Loader2 className="animate-spin" aria-hidden />
          ) : (
            <Download aria-hidden />
          )}
          Save image
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void share()}
        >
          <Share2 aria-hidden />
          Share
        </Button>
      </div>
      {exporting ? (
        <BowlExportFrame
          ref={frameRef}
          matchups={matchups}
          title={title}
          subtitle={subtitle}
          logo={logo}
        />
      ) : null}
    </>
  );
}
