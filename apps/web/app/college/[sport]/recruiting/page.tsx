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
  portalWirePath,
  recruitingIsPublic,
} from "@/features/portal/portal-queries";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string }>;

const KIND = "high_school";

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport } = await params;
  if (!recruitingIsPublic() || !isPortalSport(sport)) return {};
  const { current } = await getCachedPortalCycles(sport, KIND);
  const wire = await getPortalWirePage(sport, current, KIND);
  return getPageMetadata({
    title: portalWireTitle(sport, current, KIND),
    description: portalWireDescription(sport, current, KIND),
    slug: portalWirePath(sport, undefined, KIND),
    // Nothing to list yet: keep the empty page out of search.
    noIndex: !wire?.counts.all,
  });
}

/** One sport's high school recruiting tracker: the newest class. */
export default function RecruitingPage({ params }: { params: Params }) {
  // Static: the switch is read at build time, so hidden recruiting is a real 404.
  if (!recruitingIsPublic()) notFound();
  return (
    <Suspense fallback={<WirePageSkeleton />}>
      {params.then(({ sport }) => (
        <WirePage sport={sport} cycleYear={null} kind={KIND} />
      ))}
    </Suspense>
  );
}
