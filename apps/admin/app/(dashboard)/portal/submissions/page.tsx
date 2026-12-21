import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  SubmissionsSection,
  SubmissionsSectionSkeleton,
} from "@/features/portal/components/submissions-section";
import { firstParam } from "@/features/portal/portal-params";

export default function Page({
  searchParams,
}: PageProps<"/portal/submissions">) {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Transfer portal"
        eyebrowHref="/portal"
        title="Submissions"
      >
        Moves reported through the public form. Check each one, then add the
        player or record the move yourself: nothing here reaches the site on its
        own.
      </PageHeader>
      <Suspense fallback={<SubmissionsSectionSkeleton />}>
        {searchParams.then(({ status, page }) => (
          <SubmissionsSection
            status={firstParam(status)}
            page={firstParam(page)}
          />
        ))}
      </Suspense>
    </div>
  );
}
