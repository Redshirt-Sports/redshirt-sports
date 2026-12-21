import "server-only";

import {
  listJobs,
  listPools,
  listRuns,
  poolOverview,
} from "@redshirt-sports/db/ratings";

import { requireArea } from "@/lib/access";

// Admin reads that must show the latest save, so none is cached: pages
// stream them inside Suspense.

export async function getRatingsBootstrap() {
  await requireArea("admin");
  const pools = await listPools();
  return Promise.all(
    pools.map(async (pool) => ({
      id: pool.id,
      name: pool.name,
      slug: pool.slug,
      sportSlug: pool.sportSlug,
      isActive: pool.isActive,
      isPublic: pool.isPublic,
      methodVersion: pool.methodVersion,
      overview: await poolOverview(pool),
      runs: await listRuns(pool.id),
      jobs: await listJobs(pool.id),
    })),
  );
}

export type RatingsBootstrap = Awaited<ReturnType<typeof getRatingsBootstrap>>;
export type RatingsPoolState = RatingsBootstrap[number];
