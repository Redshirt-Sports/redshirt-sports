import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  NewPlayerEntry,
  NewPlayerEntrySkeleton,
} from "@/features/portal/components/new-player-entry";
import { firstParam } from "@/features/portal/portal-params";

export default function Page({ searchParams }: PageProps<"/portal/new">) {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Transfer portal"
        eyebrowHref="/portal"
        title="Add player"
      />
      <Suspense fallback={<NewPlayerEntrySkeleton />}>
        {searchParams.then(({ submission }) => (
          <NewPlayerEntry submissionId={firstParam(submission) ?? null} />
        ))}
      </Suspense>
    </div>
  );
}
