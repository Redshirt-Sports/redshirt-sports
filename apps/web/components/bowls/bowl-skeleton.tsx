import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

const CARD_KEYS = Array.from({ length: 12 }, (_, index) => `card-${index}`);

/** Shaped like `BowlPageView`: header, pickers, share buttons, bowl cards. */
export function BowlSkeleton() {
  return (
    <div className="flex flex-col gap-6 pb-12">
      <div className="mx-auto flex w-full max-w-site flex-col gap-3 px-4 pt-6 lg:px-6">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-9 w-96 max-w-full sm:h-10" />
        <Skeleton className="h-5 w-64 max-w-full" />
        <div className="flex flex-wrap items-end gap-3">
          <Skeleton className="h-[3.75rem] w-28" />
          <Skeleton className="h-[3.75rem] w-72" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="h-8 w-20" />
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-site gap-3 px-4 sm:grid-cols-2 lg:grid-cols-3 lg:px-6">
        {CARD_KEYS.map((key) => (
          <Skeleton key={key} className="h-[6.5rem] w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
