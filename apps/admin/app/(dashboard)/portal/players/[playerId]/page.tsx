import { Suspense } from "react";

import {
  PlayerDeskPage,
  PlayerDeskPageSkeleton,
} from "@/features/portal/components/player-desk-page";

export default function Page({
  params,
}: PageProps<"/portal/players/[playerId]">) {
  return (
    <Suspense fallback={<PlayerDeskPageSkeleton />}>
      {params.then(({ playerId }) => (
        <PlayerDeskPage kind="transfer" playerId={playerId} />
      ))}
    </Suspense>
  );
}
