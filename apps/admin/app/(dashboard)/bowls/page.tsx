import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  BowlsDesk,
  BowlsDeskSkeleton,
} from "@/features/bowls/components/bowls-desk";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader eyebrow="Bowl projections" title="Bowls">
        Each writer makes their own projection for a week; start one from an
        earlier week to carry its picks over. When a team declines a bid, put
        the new team in and mark who it replaced. Published projections update
        on the site and in every article that embeds them.
      </PageHeader>
      <Suspense fallback={<BowlsDeskSkeleton />}>
        <BowlsDesk />
      </Suspense>
    </div>
  );
}
