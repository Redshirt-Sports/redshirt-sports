"use client";

import { useRouter } from "next/navigation";
import { VisualEditing } from "next-sanity/visual-editing/client-component";
import type { ComponentProps } from "react";

/** Keeps Studio's loading indicator up while the refreshed page arrives. */
const REFRESH_INDICATOR_MS = 1000;

/**
 * Sanity's visual editing, refreshing the page after each edit in Studio.
 *
 * By default it leaves edits to a live connection that needs a Sanity token in
 * the browser. We keep the token on the server (see `defineLive` in
 * `packages/sanity/src/live.ts`), so Studio's own edit messages do the job.
 */
export function DraftVisualEditing(
  props: Omit<ComponentProps<typeof VisualEditing>, "refresh">,
) {
  const router = useRouter();

  return (
    <VisualEditing
      {...props}
      refresh={() => {
        router.refresh();
        return new Promise((resolve) =>
          setTimeout(resolve, REFRESH_INDICATOR_MS),
        );
      }}
    />
  );
}
