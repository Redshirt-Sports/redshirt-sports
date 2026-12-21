import "server-only";

import {
  listActivePollVoterUserIdsByPollIds,
  listAutoPublishSchedule,
  listPollAttendance,
  listPolls,
  listSports,
  listUsers,
  revokeAssignmentsForNonVoters,
} from "@redshirt-sports/db/queries";
import { after } from "next/server";

import { describeAutoPublish } from "@/features/polls/auto-publish-label";
import { requireArea } from "@/lib/access";
import { timedStep } from "@/lib/slow-steps";

// Admin-only reads that must show the latest save, so none is cached: pages
// stream them inside Suspense.

/** Every poll, with its sport and when it next publishes on its own. */
export async function getPollsManagerData() {
  await requireArea("admin");
  const [polls, sports, schedule] = await Promise.all([
    listPolls({ activeOnly: false }),
    listSports(),
    listAutoPublishSchedule(),
  ]);
  return {
    sports,
    polls: polls.map((poll) => ({
      id: poll.id,
      name: poll.name,
      slug: poll.slug,
      isActive: poll.isActive,
      autoPublish: poll.autoPublish,
      autoPublishLabel: (() => {
        const next = schedule.get(poll.id);
        return next ? describeAutoPublish(next) : null;
      })(),
      sportId: poll.sportId,
      sportSlug: poll.sport?.slug ?? "",
      sportName: poll.sport?.name ?? "",
      divisionSportId: poll.divisionSportId,
    })),
  };
}

/** Polls, users, and who votes in which poll, for the Voters page. */
export async function getVotersPageData() {
  await requireArea("admin");

  after(() => {
    void revokeAssignmentsForNonVoters();
  });

  const [polls, users] = await Promise.all([listPolls(), listUsers()]);
  const assignmentsByPollId = await listActivePollVoterUserIdsByPollIds(
    polls.map((poll) => poll.id),
  );

  return {
    polls: polls.map((poll) => ({
      id: poll.id,
      name: poll.name,
      slug: poll.slug,
      sportSlug: poll.sport?.slug ?? "",
    })),
    users: users.map((user) => ({
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      organization: user.organization,
      isVoter: user.isVoter,
    })),
    assignmentsByPollId: Object.fromEntries(assignmentsByPollId) as Record<
      string,
      string[]
    >,
  };
}

/** Missed ballots and lockouts per poll, for the home page. */
export async function getAttendanceData() {
  await requireArea("admin");
  return timedStep("home: poll attendance", () => listPollAttendance());
}
