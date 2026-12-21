import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import {
  PlayerFilmFormRoute,
  type PlayerParams,
  playerFilmFormMetadata,
} from "@/features/portal/components/player-route";
import { portalIsPublic } from "@/features/portal/portal-queries";

export function generateMetadata({
  params,
}: {
  params: PlayerParams;
}): Promise<Metadata> {
  return playerFilmFormMetadata(params);
}

export default function SuggestFilmPage({ params }: { params: PlayerParams }) {
  // Static: the switch is read at build time, so a hidden portal is a real 404.
  if (!portalIsPublic()) notFound();
  return (
    <Suspense>
      {params.then(({ slugId }) => (
        <PlayerFilmFormRoute slugId={slugId} />
      ))}
    </Suspense>
  );
}
