import { Suspense } from "react";

import {
  VotersSection,
  VotersSectionSkeleton,
} from "@/features/polls/components/voters-section";

export default function Page() {
  return (
    <div className="p-6">
      <Suspense fallback={<VotersSectionSkeleton />}>
        <VotersSection />
      </Suspense>
    </div>
  );
}
