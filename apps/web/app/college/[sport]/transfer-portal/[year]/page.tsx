import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import {
  portalWireDescription,
  portalWireTitle,
  WireCyclePage,
  WirePageSkeleton,
} from "@/features/portal/components/wire-page";
import {
  getPortalWirePage,
  isPortalSport,
  parseCycleYear,
  portalIsPublic,
  portalWirePath,
} from "@/features/portal/portal-queries";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; year: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, year } = await params;
  const cycleYear = parseCycleYear(year);
  if (!portalIsPublic() || !isPortalSport(sport) || cycleYear === null) {
    return {};
  }
  const wire = await getPortalWirePage(sport, cycleYear);
  return getPageMetadata({
    title: portalWireTitle(sport, cycleYear),
    description: portalWireDescription(sport, cycleYear),
    slug: portalWirePath(sport, cycleYear),
    noIndex: !wire?.counts.all,
  });
}

export default function TransferPortalCyclePage({
  params,
}: {
  params: Params;
}) {
  if (!portalIsPublic()) notFound();
  return (
    <Suspense fallback={<WirePageSkeleton />}>
      {params.then(({ sport, year }) => (
        <WireCyclePage sport={sport} year={year} />
      ))}
    </Suspense>
  );
}
