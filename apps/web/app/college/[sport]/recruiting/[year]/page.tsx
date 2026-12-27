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
  portalWirePath,
  recruitingIsPublic,
} from "@/features/portal/portal-queries";
import { getPageMetadata } from "@/lib/global-seo-settings";

type Params = Promise<{ sport: string; year: string }>;

const KIND = "high_school";

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { sport, year } = await params;
  const cycleYear = parseCycleYear(year);
  if (!recruitingIsPublic() || !isPortalSport(sport) || cycleYear === null) {
    return {};
  }
  const wire = await getPortalWirePage(sport, cycleYear, KIND);
  return getPageMetadata({
    title: portalWireTitle(sport, cycleYear, KIND),
    description: portalWireDescription(sport, cycleYear, KIND),
    slug: portalWirePath(sport, cycleYear, KIND),
    noIndex: !wire?.counts.all,
  });
}

/** One sport's high school recruiting tracker for one class. */
export default function RecruitingClassPage({ params }: { params: Params }) {
  if (!recruitingIsPublic()) notFound();
  return (
    <Suspense fallback={<WirePageSkeleton />}>
      {params.then(({ sport, year }) => (
        <WireCyclePage sport={sport} year={year} kind={KIND} />
      ))}
    </Suspense>
  );
}
