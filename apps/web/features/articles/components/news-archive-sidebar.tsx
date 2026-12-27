import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";

import { LiveAdSlot } from "@/components/live-ad-slot";
import { RankingsWidgetSlot } from "@/features/rankings/components/rankings-widget-slot";
import { SPORT_SLUG_MAP } from "@/features/rankings/vote-ballot";

export function NewsArchiveSidebar({
  sportSlug,
  fetchOptions,
}: {
  sportSlug: string | null;
  fetchOptions: DynamicFetchOptions;
}) {
  return (
    <aside className="grid content-start gap-6" aria-label="Sidebar">
      {/* An unknown sport 404s in the page; don't throw a 500 beside it. */}
      <RankingsWidgetSlot
        sport={sportSlug ? SPORT_SLUG_MAP[sportSlug] : undefined}
      />
      <LiveAdSlot
        placement="news-sidebar"
        sportSlugs={sportSlug ? [sportSlug] : []}
        fetchOptions={fetchOptions}
        className="w-full max-w-[300px]"
      />
    </aside>
  );
}
