import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  MergeComparisonSection,
  MergeComparisonSectionSkeleton,
} from "@/features/portal/components/merge-comparison-section";
import { toPlayerId } from "@/features/portal/portal-params";

export default function Page({
  searchParams,
}: PageProps<"/portal/duplicates/compare">) {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Possible duplicates"
        eyebrowHref="/portal/duplicates"
        title="Compare players"
      >
        Pick the player to keep: usually the one with the fuller history. In a
        sport both have, only the kept player's history stays on the site.
      </PageHeader>
      <Suspense fallback={<MergeComparisonSectionSkeleton />}>
        {searchParams.then(({ a, b }) => (
          <MergeComparisonSection a={toPlayerId(a)} b={toPlayerId(b)} />
        ))}
      </Suspense>
    </div>
  );
}
