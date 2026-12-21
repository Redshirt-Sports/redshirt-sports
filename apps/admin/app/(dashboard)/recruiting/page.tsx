import { Suspense } from "react";

import {
  PlayerDeskHeader,
  PlayerDeskList,
  PlayerDeskListSkeleton,
} from "@/features/portal/components/player-desk-list";

export default function Page({ searchParams }: PageProps<"/recruiting">) {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PlayerDeskHeader kind="high_school" />
      <Suspense fallback={<PlayerDeskListSkeleton />}>
        {searchParams.then((resolved) => (
          <PlayerDeskList kind="high_school" searchParams={resolved} />
        ))}
      </Suspense>
    </div>
  );
}
