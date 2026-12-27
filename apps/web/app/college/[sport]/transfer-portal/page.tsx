import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import {
  portalWireDescription,
  portalWireTitle,
  WirePage,
  WirePageSkeleton,
} from "@/features/portal/components/wire-page";
import {
  getCachedPortalCycles,
  getPortalWirePage,
  isPortalSport,
  portalIsPublic,
  portalWirePath,
} from "@/features/portal/portal-queries";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport } = await params;
  if (!portalIsPublic() || !isPortalSport(sport)) return {};
  const { current } = await getCachedPortalCycles(sport);
  const wire = await getPortalWirePage(sport, current);
  return getPageMetadata({
    title: portalWireTitle(sport, current),
    description: portalWireDescription(sport, current),
    slug: portalWirePath(sport),
    // Nothing to list yet: keep the empty page out of search.
    noIndex: !wire?.counts.all,
  });
}

export default function TransferPortalPage({ params }: { params: Params }) {
  // Static: the switch is read at build time, so a hidden portal is a real 404.
  if (!portalIsPublic()) notFound();
  return (
    <Suspense fallback={<WirePageSkeleton />}>
      {params.then(({ sport }) => (
        <WirePage sport={sport} cycleYear={null} />
      ))}
    </Suspense>
  );
}
