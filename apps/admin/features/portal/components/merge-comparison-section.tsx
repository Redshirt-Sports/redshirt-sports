import { Button } from "@redshirt-sports/ui/components/button";
import { Input } from "@redshirt-sports/ui/components/input";
import { Label } from "@redshirt-sports/ui/components/label";
import { Skeleton } from "@redshirt-sports/ui/components/skeleton";
import { notFound } from "next/navigation";

import { MergeDesk } from "@/features/portal/components/duplicates";
import { getMergeComparison } from "@/features/portal/portal-queries";

/** Asks for the second player when only one was given (from a player page). */
function PickSecond({ a }: { a: number }) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="a" value={a} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="compare-b">Other player's id</Label>
        <Input
          id="compare-b"
          name="b"
          inputMode="numeric"
          className="w-40"
          required
        />
      </div>
      <Button type="submit">Compare</Button>
    </form>
  );
}

/** Two players side by side and the merge, or a box for the second id. */
export async function MergeComparisonSection({
  a,
  b,
}: {
  a: number | null;
  b: number | null;
}) {
  if (!a) notFound();
  if (!b) return <PickSecond a={a} />;
  const comparison = await getMergeComparison(a, b);
  if (!comparison) notFound();
  return <MergeDesk comparison={comparison} />;
}

export function MergeComparisonSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading the comparison</span>
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
