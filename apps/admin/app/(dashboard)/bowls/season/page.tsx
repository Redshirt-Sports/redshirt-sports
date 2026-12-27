import { Suspense } from "react";

import {
  BowlSeasonSection,
  BowlSeasonSectionSkeleton,
} from "@/features/bowl-seasons/components/bowl-season-section";

export default function Page() {
  return (
    <Suspense fallback={<BowlSeasonSectionSkeleton />}>
      <BowlSeasonSection />
    </Suspense>
  );
}
