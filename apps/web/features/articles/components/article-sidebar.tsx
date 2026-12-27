import type { ReactNode } from "react";

import { MoreFromAuthorCard } from "@/features/articles/components/more-from-author-card";

export function ArticleSidebar({
  adSlot,
  rankings,
  moreFromAuthor,
  authorName,
}: {
  /**
   * Sponsorship placement, last in the sidebar: it streams in after the page
   * paints, and nothing below it may move when it does.
   */
  adSlot?: ReactNode;
  rankings?: ReactNode;
  moreFromAuthor: Array<{ _id: string; title: string; slug: string }>;
  authorName?: string | null;
}) {
  return (
    <div className="grid content-start">
      <div className="grid gap-6 lg:sticky lg:top-24">
        <aside className="hidden gap-6 lg:grid" aria-label="Sidebar">
          {rankings}
          {authorName ? (
            <MoreFromAuthorCard
              authorName={authorName}
              posts={moreFromAuthor}
            />
          ) : null}
        </aside>
        {/* Outside the sidebar: phones show the sponsorship too, last. */}
        {adSlot}
      </div>
    </div>
  );
}
