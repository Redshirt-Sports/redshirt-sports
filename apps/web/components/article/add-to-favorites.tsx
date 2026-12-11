import { buttonVariants } from "@redshirt-sports/ui/components/button";
import { cn } from "@redshirt-sports/ui/lib/utils";
import { Star } from "lucide-react";

import { getSiteEmailDomain } from "@/lib/get-base-url";

/**
 * Google's favorites tool, opened on this site. A reader who adds it sees
 * more of our stories in their own Top Stories (and AI Mode). Google wants
 * the bare domain in `q` and the words "Add to favorites" on the button.
 * https://developers.google.com/search/docs/appearance/favorites
 */
export function googleFavoritesUrl(domain = getSiteEmailDomain()) {
  return `https://www.google.com/preferences/favorites?q=${encodeURIComponent(domain)}`;
}

/**
 * A plain link rather than Google's publisher.js button: no third-party
 * script, no CSP change, and it renders at its final size, so nothing
 * shifts when it loads. The Google "G" comes from Studio settings
 * (`googleFavoritesIcon`); without one, a star stands in.
 */
export function AddToFavoritesLink({
  iconUrl,
  className,
}: {
  iconUrl?: string | null;
  className?: string;
}) {
  return (
    <a
      href={googleFavoritesUrl()}
      target="_blank"
      rel="noopener"
      className={cn(
        buttonVariants({ variant: "outline", size: "sm" }),
        className,
      )}
    >
      {iconUrl ? (
        // Sized in the markup so the button never changes width as it loads.
        <img src={iconUrl} alt="" width={16} height={16} className="size-4" />
      ) : (
        <Star aria-hidden />
      )}
      Add to favorites
      <span className="sr-only"> on Google (opens in a new tab)</span>
    </a>
  );
}

/** End-of-article prompt: what favoriting does, then the button. */
export function AddToFavoritesCallout({
  iconUrl,
}: {
  iconUrl?: string | null;
}) {
  return (
    <aside
      aria-label="Follow Redshirt Sports on Google"
      className="mx-auto mt-10 flex max-w-article flex-wrap items-center justify-between gap-4 rounded-xl border p-4"
    >
      <p className="min-w-0 flex-1 basis-64 text-sm">
        <span className="font-semibold">
          See more Redshirt Sports on Google.
        </span>{" "}
        <span className="text-muted-foreground">
          Add us to your favorites and Google shows more of our stories in your
          Top Stories.
        </span>
      </p>
      <AddToFavoritesLink iconUrl={iconUrl} />
    </aside>
  );
}
