import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  NewPlayerEntry,
  NewPlayerEntrySkeleton,
} from "@/features/portal/components/new-player-entry";
import { DESKS } from "@/features/portal/desks";

export default function Page() {
  const desk = DESKS.high_school;
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        eyebrow={desk.eyebrow}
        eyebrowHref={desk.base}
        title={desk.add}
      />
      <Suspense fallback={<NewPlayerEntrySkeleton />}>
        <NewPlayerEntry kind="high_school" />
      </Suspense>
    </div>
  );
}
