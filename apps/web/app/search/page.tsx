import { getDynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { isStoryType } from "@redshirt-sports/sanity/story-types";
import type { Metadata } from "next";

import Loading from "@/app/search/loading";
import { SearchPage } from "@/features/search/components/search-page";
import { normalizeSearchTerm } from "@/features/search/search-term";
import { draftAwareSearchParamsPage } from "@/lib/draft-cache";
import { getPageMetadata } from "@/lib/global-seo-settings";
import { searchPageMetaDescription } from "@/lib/page-meta-descriptions";
import { validatePageIndex } from "@/utils/validate-page-index";

export async function generateMetadata(): Promise<Metadata> {
  const { perspective } = await getDynamicFetchOptions();
  return getPageMetadata(
    {
      title: "Search Results",
      description: searchPageMetaDescription(),
      slug: "/search",
      noIndex: true,
    },
    perspective,
  );
}

type SearchParams = { [key: string]: string | string[] | undefined };

export default function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return draftAwareSearchParamsPage(
    searchParams,
    <Loading />,
    async (resolved, options) => {
      const typeParam = first(resolved.type);
      return (
        <SearchPage
          term={normalizeSearchTerm(resolved.q)}
          typeParam={
            typeParam === "all" || isStoryType(typeParam)
              ? typeParam
              : undefined
          }
          sort={first(resolved.sort) === "newest" ? "newest" : "relevance"}
          pageIndex={validatePageIndex(first(resolved.page))}
          {...options}
        />
      );
    },
  );
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
