"use client";

import { analytics } from "@redshirt-sports/analytics";
import { Button } from "@redshirt-sports/ui/components/button";
import { Share2 } from "lucide-react";

import { getBaseUrl } from "@/lib/get-base-url";
import { shareLink } from "@/lib/share-link";

export function ArticleShareToolbar({
  slug,
  title,
}: {
  slug: string;
  title: string;
}) {
  const onShare = async () => {
    analytics?.capture("share_clicked", { method: "native_share", slug });
    await shareLink({ url: `${getBaseUrl()}/${slug}`, title });
  };

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="size-8"
      onClick={() => void onShare()}
      aria-label="Share"
    >
      <Share2 className="size-4" aria-hidden />
    </Button>
  );
}
