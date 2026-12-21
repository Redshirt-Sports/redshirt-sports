import { Suspense } from "react";

import {
  BowlProjectionDesk,
  BowlProjectionDeskSkeleton,
} from "@/features/bowls/components/bowl-projection-desk";

export default function Page({ params }: PageProps<"/bowls/[projectionId]">) {
  return (
    <Suspense fallback={<BowlProjectionDeskSkeleton />}>
      {params.then(({ projectionId }) => (
        <BowlProjectionDesk projectionId={projectionId} />
      ))}
    </Suspense>
  );
}
