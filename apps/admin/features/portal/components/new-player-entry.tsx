import { Skeleton } from "@redshirt-sports/ui/components/skeleton";

import type { EntryKind } from "@/features/portal/components/entry-fields";
import { NewPlayerForm } from "@/features/portal/components/new-player-form";
import {
  getPortalSports,
  getSubmissionForEntry,
} from "@/features/portal/portal-queries";

/**
 * The Add player form, prefilled from a public submission when one is
 * given and still waiting.
 */
export async function NewPlayerEntry({
  kind,
  submissionId,
}: {
  kind?: EntryKind;
  submissionId?: string | null;
}) {
  const [sports, submission] = await Promise.all([
    getPortalSports(),
    submissionId ? getSubmissionForEntry(submissionId) : null,
  ]);
  // Only a waiting, readable submission prefills the form.
  const from =
    submission?.status === "new" && submission.payload
      ? { ...submission, payload: submission.payload }
      : null;
  return (
    <>
      {from ? (
        <p className="bg-muted/50 rounded-lg border p-3 text-sm">
          From submission #{from.id}: check the details, and pick the school
          from the list if it&apos;s there. Saving marks the submission
          accepted.
          {from.payload.move === "committed" ? (
            <>
              {" "}
              They reported a commitment
              {from.payload.destinationSchool
                ? ` to ${from.payload.destinationSchool}`
                : ""}
              : record it on the player&apos;s page after saving.
            </>
          ) : null}
        </p>
      ) : null}
      <NewPlayerForm
        sports={sports}
        kind={kind}
        submission={
          from
            ? {
                id: from.id,
                submitterRole: from.submitterRole,
                payload: from.payload,
              }
            : undefined
        }
      />
    </>
  );
}

export function NewPlayerEntrySkeleton() {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading the form</span>
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
