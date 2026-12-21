import { cn } from "@redshirt-sports/ui/lib/utils";
import type * as React from "react";

/**
 * A box that scrolls content with nothing focusable in it, like a table of
 * plain text. Safari gives such a box no tab stop, so without one a keyboard
 * can't scroll it. `aria-label` is what a screen reader says on arriving.
 */
export function ScrollRegion({
  className,
  ...props
}: React.ComponentProps<"section"> & { "aria-label": string }) {
  return (
    <section
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard's only way to scroll it
      tabIndex={0}
      className={cn(
        "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        className,
      )}
      {...props}
    />
  );
}
