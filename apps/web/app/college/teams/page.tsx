import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import type { Metadata } from "next";

import CollegeTeamsLoading from "@/features/teams/components/college-teams-loading";
import {
  COLLEGE_TEAMS_META_DESCRIPTION,
  TeamDirectoryPage,
} from "@/features/teams/components/team-directory-page";
import { draftAwarePage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";

export async function generateMetadata(): Promise<Metadata> {
  const { perspective } = await getDynamicFetchOptions();
  return getPageMetadata(
    {
      title: "College Teams",
      description: COLLEGE_TEAMS_META_DESCRIPTION,
      slug: "/college/teams",
    },
    perspective,
  );
}

export default async function CollegeTeamsPage() {
  return draftAwarePage(<CollegeTeamsLoading />, async (options) => (
    <TeamDirectoryPage {...options} />
  ));
}
