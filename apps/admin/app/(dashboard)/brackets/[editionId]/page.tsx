import { Suspense } from "react";

import {
  BracketEditionDesk,
  BracketEditionDeskSkeleton,
} from "@/features/brackets/components/bracket-edition-desk";

export default function Page({ params }: PageProps<"/brackets/[editionId]">) {
  return (
    <Suspense fallback={<BracketEditionDeskSkeleton />}>
      {params.then(({ editionId }) => (
        <BracketEditionDesk editionId={editionId} />
      ))}
    </Suspense>
  );
}
