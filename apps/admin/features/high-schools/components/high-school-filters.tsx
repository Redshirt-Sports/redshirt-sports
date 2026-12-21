import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { DeskFilters } from "@/components/desk-filters";
import { getHighSchoolStates } from "@/features/high-schools/high-schools-queries";

/** Search, state, players and sort for the list; all in the URL. */
export async function HighSchoolFilters() {
  const states = await getHighSchoolStates();
  return (
    <DeskFilters
      searchPlaceholder="Search by name or city"
      selects={[
        {
          param: "state",
          label: "State",
          anyLabel: "All states",
          className: "w-36",
          options: states.map(({ state, schools }) => ({
            value: state ?? "none",
            label: `${state ?? "No state"} (${schools.toLocaleString()})`,
          })),
        },
        {
          param: "players",
          label: "Players",
          anyLabel: "Any players",
          className: "w-40",
          options: [
            { value: "with", label: "Has players" },
            { value: "without", label: "No players" },
          ],
        },
        {
          param: "sort",
          label: "Sort",
          anyLabel: "Sort by name",
          className: "w-40",
          options: [
            { value: "players", label: "Most players" },
            { value: "newest", label: "Newest first" },
          ],
        },
      ]}
    />
  );
}

export function HighSchoolFiltersSkeleton() {
  return (
    <div className="flex flex-wrap items-center gap-2" aria-hidden="true">
      <Skeleton className="h-9 w-full sm:w-72" />
      <Skeleton className="h-9 w-36" />
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-9 w-40" />
    </div>
  );
}
