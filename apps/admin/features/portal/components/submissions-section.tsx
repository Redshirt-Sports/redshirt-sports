import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import { SubmissionInboxList } from "@/features/portal/components/submission-inbox";
import { getSubmissionInbox } from "@/features/portal/portal-queries";

/** One status of the public submissions inbox, one page at a time. */
export async function SubmissionsSection({
  status,
  page,
}: {
  status?: string;
  page?: string;
}) {
  const inbox = await getSubmissionInbox({ status, page });
  return <SubmissionInboxList inbox={inbox} />;
}

export function SubmissionsSectionSkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading submissions</span>
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}
