import { Suspense } from "react";

import {
  DashboardHome,
  DashboardHomeSkeleton,
} from "@/features/dashboard/components/dashboard-home";

export default function Page() {
  return (
    <Suspense fallback={<DashboardHomeSkeleton />}>
      <DashboardHome />
    </Suspense>
  );
}
