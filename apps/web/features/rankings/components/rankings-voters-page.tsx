import {
  formatWeekSegment,
  type SportParam,
} from "@redshirt-sports/clients/espn";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JsonLdScript } from "@/components/json-ld";
import { RankingsVotersPanel } from "@/features/rankings/components/rankings-voters-panel";
import { formatVoterSince } from "@/features/rankings/format-voter-since";
import { rankingsVotersMetaDescription } from "@/features/rankings/meta-descriptions";
import { rankingsMethodologyHref } from "@/features/rankings/rankings-nav";
import {
  getCachedActivePollVoters,
  getCachedLatestFinalRankings,
  getCachedPollVoterBallotStatsForSeason,
  getCachedPollWeekBallotContext,
} from "@/features/rankings/rankings-queries";
import { pollDivisionLabel } from "@/features/rankings/rankings-widget-queries";
import { voterBallotSlug } from "@/features/rankings/voter-ballot-slug";
import { buildIndexedPageJsonLd } from "@/lib/page-json-ld";
import { sportNavLabel } from "@/lib/sport-nav";

export async function RankingsVoters({
  sport,
  division,
}: {
  sport: string;
  division: string;
}) {
  const sportParam = sport as SportParam;
  const divisionName = pollDivisionLabel(division);
  const sportLabel = sportNavLabel(sport, sport);
  const methodologyHref = rankingsMethodologyHref();

  const latest = await getCachedLatestFinalRankings({ sport, division });
  if (!latest) {
    notFound();
  }

  const [voters, ballotContext, ballotStats] = await Promise.all([
    getCachedActivePollVoters({ division, sport: sportParam }),
    getCachedPollWeekBallotContext({
      year: latest.year,
      week: latest.week,
      division,
      sport: sportParam,
    }),
    getCachedPollVoterBallotStatsForSeason({
      division,
      sport: sportParam,
      year: latest.year,
    }),
  ]);

  const weekPath = `/college/${sport}/rankings/${division}/${latest.year}/${formatWeekSegment(latest.week)}`;
  const byVoterHref = `${weekPath}/ballots/by-voter`;

  const voterRows = voters.map((row) => {
    const stats = ballotStats.get(row.userId);
    return {
      id: row.id,
      name: `${row.user.firstName ?? ""} ${row.user.lastName ?? ""}`.trim(),
      organization: row.user.organization ?? "",
      organizationRole: row.user.organizationRole ?? "",
      ballotsSubmittedLabel: String(stats?.seasonBallotCount ?? 0),
      totalBallotsLabel: String(stats?.totalBallotCount ?? 0),
      voterSinceLabel: formatVoterSince(stats?.voterSince),
      latestBallotHref: `${byVoterHref}?voter=${voterBallotSlug(
        `${row.user.firstName ?? ""} ${row.user.lastName ?? ""}`.trim(),
      )}`,
    };
  });
  voterRows.sort((a, b) =>
    a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
  );

  const ballotsCounted = ballotContext?.ballotsCounted ?? 0;
  const ballotsSubmittedLabel = `${ballotsCounted} / ${voterRows.length}`;
  const outletCount = new Set(
    voterRows.map((v) => v.organization).filter(Boolean),
  ).size;

  const votersPath = `/college/${sport}/rankings/${division}/voters`;

  return (
    <>
      <JsonLdScript
        id={`rankings-voters-${sport}-${division}`}
        data={buildIndexedPageJsonLd({
          pageType: "CollectionPage",
          name: `${sportLabel} ${divisionName} Poll Voters`,
          description: rankingsVotersMetaDescription(sportLabel, divisionName),
          path: votersPath,
          breadcrumbs: [
            { name: "Home", path: "/" },
            { name: sportLabel, path: `/college/${sport}/news` },
            { name: "Rankings", path: `/college/${sport}/rankings` },
            { name: "Voters", path: votersPath },
          ],
          items: voterRows.map((voter) => ({
            name: voter.name || "Voter",
            path: voter.latestBallotHref,
          })),
        })}
      />
      <div className="mt-3 min-w-0">
        <div className="kicker text-primary">
          Redshirt Sports Poll · {divisionName}
        </div>
        <h1 className="font-display text-[2.3rem] font-extrabold leading-[1.08] lg:text-headline-lg">
          {divisionName} Poll Voters
        </h1>
        <p className="mt-2 max-w-full text-sm text-muted-foreground">
          {latest.year} panel · {voterRows.length} voters · published by admins
          each season ·{" "}
          <Link
            href={methodologyHref}
            prefetch={false}
            className="text-primary underline underline-offset-2"
          >
            Methodology
          </Link>
        </p>
      </div>

      <RankingsVotersPanel
        voters={voterRows}
        seasonYear={latest.year}
        divisionName={divisionName}
        ballotsSubmittedLabel={ballotsSubmittedLabel}
        outletCount={outletCount}
        methodologyHref={methodologyHref}
      />
    </>
  );
}
