"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { Share2 } from "lucide-react";

import { shareLink } from "@/lib/share-link";

export function RankingsShareButton({ title }: { title: string }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="size-9"
      aria-label="Share"
      onClick={() => void shareLink({ title, url: window.location.href })}
    >
      <Share2 className="size-4" aria-hidden />
    </Button>
  );
}
