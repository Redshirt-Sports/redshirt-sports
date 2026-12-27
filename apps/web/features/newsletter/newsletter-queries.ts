import "server-only";

import { listPolls } from "@redshirt-sports/db/queries";
import { RANKINGS_CACHE_TAG } from "@redshirt-sports/db/rankings-cache-tags";
import { cacheLife, cacheTag } from "next/cache";

import { pollTopicName } from "@/features/newsletter/topics";

/** The /newsletter checkboxes: one opt-in alert per active poll. */
export async function getCachedPollOptions() {
  "use cache: remote";
  cacheTag(RANKINGS_CACHE_TAG);
  cacheLife("days");
  return (await listPolls()).map((poll) => ({
    id: poll.id,
    label: pollTopicName(poll),
  }));
}
