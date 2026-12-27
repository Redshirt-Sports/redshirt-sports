import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import {
  schoolBySlugQuery,
  TEAM_PAGE_NEWS_FETCH_SIZE,
} from "@redshirt-sports/sanity/queries";
import type { SchoolBySlugQueryResult } from "@redshirt-sports/sanity/types";
import { notFound } from "next/navigation";

import { TeamPageJsonLd } from "@/components/json-ld";
import { LiveAdSlot } from "@/components/live-ad-slot";
import { DirectionalPageTransition } from "@/components/view-transitions/directional-page-transition";
import { getCachedSchoolPosts } from "@/features/articles/articles-queries";
import { getCachedSchoolRankingHistory } from "@/features/rankings/rankings-queries";
import { getCachedTeamRatings } from "@/features/ratings/ratings-queries";
import { TeamPageContent } from "@/features/teams/components/team-page-content";
import { isTeamPageEligible } from "@/features/teams/team-page-eligibility";
import { sanityFetchPage } from "@/lib/sanity-fetch";

export async function TeamPage({
  slug,
  perspective,
  stega,
}: { slug: string } & DynamicFetchOptions) {
  const { data: school } = (await sanityFetchPage({
    query: schoolBySlugQuery,
    params: { slug },
    perspective,
    stega,
  })) as { data: SchoolBySlugQueryResult | null };

  if (!school) {
    notFound();
  }

  const [newsData, rankingHistory, ratings] = await Promise.all([
    getCachedSchoolPosts({
      schoolId: school._id,
      from: 0,
      to: TEAM_PAGE_NEWS_FETCH_SIZE,
      perspective,
      stega,
    }),
    getCachedSchoolRankingHistory(school._id),
    getCachedTeamRatings(school._id),
  ]);

  if (
    !isTeamPageEligible({
      postCount: newsData?.totalPosts ?? 0,
      hasRankings: rankingHistory.polls.length > 0,
    })
  ) {
    notFound();
  }

  const posts = newsData?.posts ?? [];
  const sportSlugs = [
    ...new Set(
      (school.conferenceAffiliations ?? [])
        .map((affiliation) => affiliation.sport?.slug)
        .filter((slug): slug is string => Boolean(slug)),
    ),
  ];
  return (
    <DirectionalPageTransition>
      <div className="min-h-screen bg-background">
        <TeamPageJsonLd school={school} />
        <TeamPageContent
          school={school}
          posts={posts}
          rankingHistory={rankingHistory}
          ratings={ratings}
          adSlot={
            <LiveAdSlot
              placement="team-sidebar"
              sportSlugs={sportSlugs}
              fetchOptions={{ perspective, stega }}
              className="w-full max-w-[300px]"
            />
          }
        />
      </div>
    </DirectionalPageTransition>
  );
}
