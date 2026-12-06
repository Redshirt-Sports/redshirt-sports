import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

const DAYS = [
  { key: "day-1", games: ["g-1"] },
  { key: "day-2", games: ["g-2", "g-3"] },
  { key: "day-3", games: ["g-4", "g-5", "g-6"] },
];
const STATS = ["bowls", "set", "opt-outs", "fourth"];

/**
 * Shaped like `BowlPageView`: masthead with pickers, share buttons and the
 * stat row, then days of games.
 */
export function BowlSkeleton() {
  return (
    <div className="flex flex-col gap-10 pb-16">
      <div className="border-b">
        <div className="mx-auto grid w-full max-w-site gap-6 px-4 pt-8 pb-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:px-6 lg:pt-12">
          <div className="flex flex-col gap-3">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-20 w-full max-w-xl sm:h-24" />
            <Skeleton className="h-5 w-64 max-w-full" />
          </div>
          <div className="flex flex-col gap-3 lg:items-end">
            <div className="flex flex-wrap items-end gap-3">
              <Skeleton className="h-[3.75rem] w-28" />
              <Skeleton className="h-[3.75rem] w-72" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-8 w-20" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border bg-border sm:grid-cols-4 lg:col-span-2">
            {STATS.map((key) => (
              <div
                key={key}
                className="flex flex-col gap-1 bg-background px-4 py-3"
              >
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-[1.875rem] w-12" />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-site flex-col gap-8 px-4 lg:px-6">
        {DAYS.map((day) => (
          <div
            key={day.key}
            className="grid border-border border-t-2 pt-3 lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-x-10"
          >
            <div className="flex items-baseline gap-3 pb-1 lg:flex-col lg:pt-4">
              <Skeleton className="h-4 w-10" />
              <Skeleton className="h-8 w-28 lg:h-12" />
            </div>
            <div className="divide-y divide-border">
              {day.games.map((game) => (
                <div
                  key={game}
                  className="grid grid-cols-[4rem_minmax(0,1fr)] gap-x-4 gap-y-3 py-5 sm:grid-cols-[5rem_minmax(0,16rem)_minmax(0,1fr)] sm:gap-x-8"
                >
                  <Skeleton className="h-8 w-12" />
                  <Skeleton className="h-12 w-48" />
                  <Skeleton className="col-start-2 h-[4.75rem] w-full max-w-md sm:col-start-3 xl:h-9" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
