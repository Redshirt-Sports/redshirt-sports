import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { PageHeader } from "@/components/page-header";
import { getBowlSeason } from "@/features/bowl-seasons/bowl-seasons-queries";
import { BowlSeasonEditor } from "@/features/bowl-seasons/components/bowl-season-editor";

/**
 * This season's bowl list and its editor. The heading names the season, so
 * it waits for the data with the rest.
 */
export async function BowlSeasonSection() {
  const { year, season, rows } = await getBowlSeason();
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Bowl projections"
        eyebrowHref="/bowls"
        title={`${year} bowl list`}
      >
        The bowls every {year} projection fills. Mark the bowls hosting a
        playoff game: writers' projections leave those out (the playoff bracket
        covers them), and the official lineup labels them. Adding from Sanity
        copies each bowl's current name and logo into this season; renaming a
        bowl in Sanity later won't change {year}. Edit a name here to fix it for
        this season only.
      </PageHeader>
      {season ? (
        <BowlSeasonEditor year={year} rows={rows} />
      ) : (
        <p className="text-muted-foreground text-sm">
          There is no {year} football season yet.
        </p>
      )}
    </div>
  );
}

export function BowlSeasonSectionSkeleton() {
  return (
    <div className="flex flex-col gap-6 p-6" aria-busy="true">
      <span className="sr-only">Loading the bowl list</span>
      <Skeleton className="h-24 w-full max-w-2xl" />
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
