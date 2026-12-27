import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

/** Kicker, headline and intro, for a text page (About, Contact, Legal) on its way. */
export function PageIntroSkeleton() {
  return (
    <div className="mx-auto max-w-site px-4 pt-12 lg:px-6" aria-busy="true">
      <span className="sr-only" role="status">
        Loading page…
      </span>
      <Skeleton className="h-4 w-28 motion-reduce:animate-none" />
      <Skeleton className="mt-3 h-12 w-full max-w-xl motion-reduce:animate-none" />
      <Skeleton className="mt-5 h-16 w-full max-w-3xl motion-reduce:animate-none" />
    </div>
  );
}
