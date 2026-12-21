import "server-only";

import { listPolls } from "@redshirt-sports/db/queries";

import { requireArea } from "@/lib/access";

// Admin reads that must show the latest save, so none is cached: pages
// stream them inside Suspense.

export async function getBallotPolls() {
  await requireArea("ballots");
  const polls = await listPolls();
  return polls
    .filter((poll) => poll.isActive)
    .map((poll) => ({
      id: poll.id,
      name: poll.name,
      slug: poll.slug,
      sportId: poll.sportId,
      sportSlug: poll.sport?.slug ?? "",
    }));
}
