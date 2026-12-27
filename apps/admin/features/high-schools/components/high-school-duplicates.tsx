import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { DuplicateGroupMerge } from "@/features/high-schools/components/duplicate-group-merge";
import { plural } from "@/features/high-schools/high-schools-format";
import { getHighSchoolDuplicates } from "@/features/high-schools/high-schools-queries";

/**
 * Schools that look like one school entered more than once, each group with
 * a way to fold the copies into the one to keep.
 */
export async function HighSchoolDuplicates({ base }: { base: string }) {
  const groups = await getHighSchoolDuplicates();
  if (groups.length === 0) {
    return (
      <p className="text-muted-foreground py-6 text-sm">
        No likely duplicates. Schools match here when their names read the same
        once “High School”, “HS” and punctuation are dropped, or are spelled
        almost the same, in the same state and city.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm">
        {plural(groups.length, "possible duplicate")}. Pick the school to keep
        in each; the others merge into it. A blank city or state matches any, so
        check the place before merging.
      </p>
      <ul className="flex flex-col gap-4">
        {groups.map((group) => (
          <li key={group.schools.map((school) => school.id).join("-")}>
            <DuplicateGroupMerge group={group} base={base} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function HighSchoolDuplicatesSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">Looking for duplicates</span>
      <Skeleton className="h-5 w-96 max-w-full" />
      {Array.from({ length: 3 }, (_, index) => (
        <Skeleton key={index} className="h-64 w-full rounded-xl" />
      ))}
    </div>
  );
}
