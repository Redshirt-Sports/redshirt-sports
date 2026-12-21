import { FLAGS, isFlagEnabled } from "@redshirt-sports/analytics/flags";
import { auth } from "@redshirt-sports/auth/server";
import type { SportParam } from "@redshirt-sports/clients/espn";
import {
  arePollRankingsPublished,
  getLatestVoterBallot,
  getPollBySportAndSlug,
  getSportIdBySlug,
  getVoterBallotForPollWeek,
  hasBallotForPollWeek,
  requireVotingSeasonInfo,
  resolveWeekIdForLegacyWeek,
} from "@redshirt-sports/db/queries";
import { client } from "@redshirt-sports/sanity/client";
import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import {
  schoolsBySportAndSubgroupingStringQuery,
  schoolsForVotesQuery,
} from "@redshirt-sports/sanity/queries";
import { buttonVariants } from "@redshirt-sports/ui/components/button";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import {
  CreateVoteFormWrapper as LegacyCreateVoteFormWrapper,
  EditVoteFormWrapper as LegacyEditVoteFormWrapper,
} from "@/features/voting/components/legacy-ballot/vote-form-wrapper";
import {
  CreateVoteFormWrapper,
  EditVoteFormWrapper,
} from "@/features/voting/components/vote-form-wrapper";
import { userCanVoteOnPoll } from "@/features/voting/require-poll-voter";
import { sanityFetchPage } from "@/lib/sanity-fetch";

type VoterBallotWithSchool = {
  id: string;
  userId: string;
  division: string;
  week: number;
  year: number;
  createdAt: Date;
  teamId: string;
  rank: number;
  points: number;
  sportId?: string;
  schoolId?: string;
  schoolName: string;
  schoolShortName: string;
  schoolAbbreviation: string;
  schoolNickname: string;
  schoolImageUrl: string;
};

async function getLatestVoterBallotWithSchools(
  userId: string,
  division: string,
  sport: SportParam,
  currentYear: number,
): Promise<VoterBallotWithSchool[]> {
  const ballots = await getLatestVoterBallot(
    userId,
    division,
    sport,
    currentYear,
  );
  const schoolIds = ballots.map((ballot) => ballot.teamId);

  const schools = await client.fetch(schoolsForVotesQuery, { schoolIds });

  const ballotsWithSchools: VoterBallotWithSchool[] = ballots.map((ballot) => {
    const school = schools.find(
      (s: { _id: string }) => s._id === ballot.teamId,
    );
    return {
      ...ballot,
      schoolName: school?.name || "",
      schoolShortName: school?.shortName || "",
      schoolAbbreviation: school?.abbreviation || "",
      schoolNickname: school?.nickname || "",
      schoolImageUrl: school?.image || "",
    };
  });

  return ballotsWithSchools;
}

const divisionHeader = [
  {
    division: "fbs",
    title: "Football Bowl Subdivision (FBS)",
    subtitle:
      "Cast your vote for the top 25 Football Bowl Subdivision (FBS) football teams.",
  },
  {
    division: "fcs",
    title: "Football Championship Subdivision (FCS)",
    subtitle:
      "Cast your vote for the top 25 playoff eligible Football Championship Subdivision (FCS) football teams.",
  },
  {
    division: "d2",
    title: "Division II",
    subtitle: "Cast your vote for the top 25 Division II teams.",
  },
  {
    division: "d3",
    title: "Division III",
    subtitle: "Cast your vote for the top 25 Division III teams.",
  },
  {
    division: "power-conferences",
    title: "Power Conferences",
    subtitle:
      "Cast your vote for the top 25 Power Conference basketball teams.",
  },
  {
    division: "mid-major",
    title: "Mid-Major",
    subtitle: "Cast your vote for the top 25 Mid-Major basketball teams.",
  },
];

/** The voter's ballot form: checks sign-in and poll access, then loads the ballot. */
export async function VotePageAuth({
  sport,
  division,
  options,
  wantsEdit = false,
}: {
  sport: SportParam;
  division: string;
  options: DynamicFetchOptions;
  /** `?edit=1`: reopen a submitted ballot. */
  wantsEdit?: boolean;
}) {
  // A voter's own ballot: never part of a prerendered shell. Without this,
  // prerendering reaches the season lookup, whose `new Date()` Next rejects.
  await connection();
  const { userId } = await auth.protect();

  const sportId = await getSportIdBySlug(sport);
  if (!sportId) {
    notFound();
  }

  const canVote = await userCanVoteOnPoll({
    userId,
    sportId,
    pollSlug: division,
  });
  if (!canVote) {
    redirect("/");
  }

  const { data: schools } = await sanityFetchPage({
    query: schoolsBySportAndSubgroupingStringQuery,
    params: { sport, subgrouping: division },
    ...options,
  });

  if (!schools) {
    notFound();
  }

  const season = await requireVotingSeasonInfo(sportId, sport);
  const { year, votingWeek } = season;

  // The season lookup already found the voting week; resolve it only if not.
  const [poll, weekId] = await Promise.all([
    getPollBySportAndSlug({ sportId, slug: division }),
    season.weekId ??
      resolveWeekIdForLegacyWeek({ sportId, year, legacyWeek: votingWeek }),
  ]);
  const pollWeek = poll && weekId ? { pollId: poll.id, weekId } : null;
  const [hasVoted, published] = pollWeek
    ? await Promise.all([
        hasBallotForPollWeek({ ...pollWeek, userId }),
        arePollRankingsPublished(pollWeek),
      ])
    : [false, false];

  if (hasVoted && (!wantsEdit || published)) {
    redirect(`/vote/college/${sport}/${division}/confirmation`);
  }

  const header = divisionHeader.find((d) => d.division === division);
  const { title, subtitle } = header || { title: "", subtitle: "" };

  if (!hasVoted && published) {
    return (
      <div className="container flex flex-col items-center gap-6 py-12 text-center">
        {title ? (
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {title}
          </h1>
        ) : null}
        <p className="text-muted-foreground text-lg">
          Voting is closed for this week. Rankings have already been published.
        </p>
        <Link href="/" className={buttonVariants()}>
          Return Home
        </Link>
      </div>
    );
  }

  const currentBallot =
    hasVoted && pollWeek
      ? await getVoterBallotForPollWeek({
          ...pollWeek,
          userId,
          division,
          sportId,
          year,
          week: votingWeek,
        })
      : [];
  const [latestBallot, ballotEditor] = await Promise.all([
    hasVoted
      ? []
      : getLatestVoterBallotWithSchools(userId, division, sport, year),
    // Off, or PostHog unreachable: the ballot as it was before the editor.
    isFlagEnabled(FLAGS.top25BallotEditor, userId, false),
  ]);

  if (!ballotEditor) {
    return (
      <div className="container">
        {title && subtitle && (
          <div className="flex flex-col gap-4 pt-12 text-center">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
              {title}
            </h1>
            <p className="text-muted-foreground text-lg">{subtitle}</p>
          </div>
        )}
        {hasVoted ? (
          <LegacyEditVoteFormWrapper
            schools={schools}
            currentBallot={currentBallot}
          />
        ) : (
          <LegacyCreateVoteFormWrapper
            schools={schools}
            previousBallot={latestBallot}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      {title && subtitle && (
        <div className="container flex flex-col gap-4 pt-12 text-center">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
            {title}
          </h1>
          <p className="text-muted-foreground text-lg">{subtitle}</p>
        </div>
      )}
      {/* The form lays out its own container, so its submit bar can span the screen. */}
      {hasVoted ? (
        <EditVoteFormWrapper schools={schools} currentBallot={currentBallot} />
      ) : (
        <CreateVoteFormWrapper
          schools={schools}
          previousBallot={latestBallot}
        />
      )}
    </div>
  );
}
