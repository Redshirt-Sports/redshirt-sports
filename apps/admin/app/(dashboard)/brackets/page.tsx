import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  BracketsDesk,
  BracketsDeskSkeleton,
} from "@/features/brackets/components/brackets-desk";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader eyebrow="Playoff brackets" title="Brackets">
        Weekly projections ("if the playoffs started today") and the committee's
        official bracket. A new projection starts from the field you pick to
        copy. Published brackets update on the site and in every article that
        embeds them.
      </PageHeader>
      <Suspense fallback={<BracketsDeskSkeleton />}>
        <BracketsDesk />
      </Suspense>
    </div>
  );
}
