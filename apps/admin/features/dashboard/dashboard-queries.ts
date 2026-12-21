import "server-only";

import {
  getAdminDashboardSnapshot,
  listAutoPublishSchedule,
} from "@redshirt-sports/db/queries";

import {
  buildDashboardData,
  type DashboardData,
} from "@/features/dashboard/build-dashboard-data";
import { requireArea } from "@/lib/access";
import { timedStep } from "@/lib/slow-steps";

export type { DashboardData } from "@/features/dashboard/build-dashboard-data";

export async function getDashboardData(): Promise<DashboardData> {
  await requireArea("admin");
  const [snapshot, autoPublish] = await Promise.all([
    timedStep("home: dashboard snapshot", () => getAdminDashboardSnapshot()),
    timedStep("home: auto-publish schedule", () => listAutoPublishSchedule()),
  ]);
  return buildDashboardData(snapshot, autoPublish);
}
