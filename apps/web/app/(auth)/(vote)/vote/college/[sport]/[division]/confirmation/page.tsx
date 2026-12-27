import type { Metadata } from "next";
import { Suspense } from "react";

import {
  VoteConfirmationContent,
  VoteConfirmationSkeleton,
} from "@/features/voting/components/vote-confirmation";
import { noIndexRobots } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Vote Confirmation",
  description: "Your Top 25 ballot has been submitted.",
  robots: noIndexRobots,
};

export default function VoteConfirmationPage({
  params,
}: PageProps<"/vote/college/[sport]/[division]/confirmation">) {
  return (
    <Suspense fallback={<VoteConfirmationSkeleton />}>
      {params.then(({ sport, division }) => (
        <VoteConfirmationContent sport={sport} division={division} />
      ))}
    </Suspense>
  );
}
