import { Button } from "@redshirt-sports/ui/components/button";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import {
  StagedSection,
  StagedSectionSkeleton,
} from "@/features/portal/components/staged-section";

export default function Page() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        eyebrow="Transfer portal"
        eyebrowHref="/portal"
        title="Staged"
        actions={
          <Button render={<Link href="/portal/new" />}>Add player</Button>
        }
      >
        Players who said they&apos;ll enter before the portal opened. The
        tracker shows them as Announced until you mark them entered, so opening
        day is a search and a click.
      </PageHeader>
      <Suspense fallback={<StagedSectionSkeleton />}>
        <StagedSection />
      </Suspense>
    </div>
  );
}
