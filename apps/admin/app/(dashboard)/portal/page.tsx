import { Suspense } from "react";

import {
  PlayerDeskHeader,
  PlayerDeskList,
  PlayerDeskListSkeleton,
} from "@/features/portal/components/player-desk-list";

export default function Page({ searchParams }: PageProps<"/portal">) {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PlayerDeskHeader kind="transfer" />
      <Suspense fallback={<PlayerDeskListSkeleton />}>
        {searchParams.then((resolved) => (
          <PlayerDeskList kind="transfer" searchParams={resolved} />
        ))}
      </Suspense>
    </div>
  );
}
