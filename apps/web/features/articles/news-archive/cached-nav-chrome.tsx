import type { DynamicFetchOptions } from "@redshirt-sports/sanity/live";
import { Suspense } from "react";

import { buildCollegeNewsFilterOptions } from "@/features/articles/college-news-filters";
import { CollegeNewsArchiveFilters } from "@/features/articles/components/college-news-archive-filters";
import { DivisionConferencePicker } from "@/features/articles/components/division-conference-picker";
import { NewsArchiveFilterBarPlaceholder } from "@/features/articles/components/news-archive-filter-bar-placeholder";
import { NewsArchiveFilters } from "@/features/articles/components/news-archive-filters";
import { ConferencePickerSkeleton } from "@/features/articles/components/news-archive-inline-skeletons";
import type { NewsArchiveSearchParams } from "@/features/articles/news-archive";
import { getCachedGlobalNavigation } from "@/features/articles/news-archive/cached-global-navigation";
import { buildSportNewsFilterOptions } from "@/features/articles/sport-news-filters";

export async function CachedCollegeNewsFiltersInner({
  filterParams,
  perspective,
  stega,
}: DynamicFetchOptions & { filterParams: NewsArchiveSearchParams }) {
  const navResponse = await getCachedGlobalNavigation({ perspective, stega });
  const { sports, divisions, conferences } = buildCollegeNewsFilterOptions(
    navResponse.data,
  );

  return (
    <CollegeNewsArchiveFilters
      sports={sports}
      divisions={divisions}
      conferences={conferences}
      initial={filterParams}
    />
  );
}

export function CollegeNewsFiltersSlot({
  filterParams,
  perspective,
  stega,
}: DynamicFetchOptions & { filterParams: NewsArchiveSearchParams }) {
  return (
    <Suspense fallback={<NewsArchiveFilterBarPlaceholder variant="college" />}>
      <CachedCollegeNewsFiltersInner
        filterParams={filterParams}
        perspective={perspective}
        stega={stega}
      />
    </Suspense>
  );
}

export async function CachedSportNewsFiltersInner({
  sportSlug,
  filterParams,
  perspective,
  stega,
}: DynamicFetchOptions & {
  sportSlug: string;
  filterParams: NewsArchiveSearchParams;
}) {
  const navResponse = await getCachedGlobalNavigation({ perspective, stega });
  const { divisions, conferences } = buildSportNewsFilterOptions(
    sportSlug,
    navResponse.data,
  );

  return (
    <NewsArchiveFilters
      sportSlug={sportSlug}
      divisions={divisions}
      conferences={conferences}
      initial={filterParams}
    />
  );
}

export function SportNewsFiltersSlot({
  sportSlug,
  filterParams,
  perspective,
  stega,
}: DynamicFetchOptions & {
  sportSlug: string;
  filterParams: NewsArchiveSearchParams;
}) {
  return (
    <Suspense fallback={<NewsArchiveFilterBarPlaceholder variant="sport" />}>
      <CachedSportNewsFiltersInner
        sportSlug={sportSlug}
        filterParams={filterParams}
        perspective={perspective}
        stega={stega}
      />
    </Suspense>
  );
}

export function FolderConferencePickerSlot({
  sportSlug,
  divisionSlug,
  divisionLabel,
  activeConferenceSlug,
  perspective,
  stega,
}: DynamicFetchOptions & {
  sportSlug: string;
  divisionSlug: string;
  divisionLabel: string;
  activeConferenceSlug?: string;
}) {
  return (
    <Suspense fallback={<ConferencePickerSkeleton />}>
      <CachedFolderConferencePicker
        sportSlug={sportSlug}
        divisionSlug={divisionSlug}
        divisionLabel={divisionLabel}
        activeConferenceSlug={activeConferenceSlug}
        perspective={perspective}
        stega={stega}
      />
    </Suspense>
  );
}

export async function CachedFolderConferencePicker({
  sportSlug,
  divisionSlug,
  divisionLabel,
  activeConferenceSlug,
  perspective,
  stega,
}: DynamicFetchOptions & {
  sportSlug: string;
  divisionSlug: string;
  divisionLabel: string;
  activeConferenceSlug?: string;
}) {
  const navResponse = await getCachedGlobalNavigation({ perspective, stega });
  const { conferences } = buildSportNewsFilterOptions(
    sportSlug,
    navResponse.data,
  );

  return (
    <DivisionConferencePicker
      sportSlug={sportSlug}
      divisionSlug={divisionSlug}
      divisionLabel={divisionLabel}
      conferences={conferences}
      activeConferenceSlug={activeConferenceSlug}
    />
  );
}

export function FolderNewsFiltersBelowHeaderSlot(
  props: DynamicFetchOptions & {
    sportSlug: string;
    filterParams: NewsArchiveSearchParams;
  },
) {
  return (
    <Suspense fallback={<NewsArchiveFilterBarPlaceholder variant="folder" />}>
      <CachedFolderNewsFiltersBelowHeaderInner {...props} />
    </Suspense>
  );
}

export async function CachedFolderNewsFiltersBelowHeaderInner({
  sportSlug,
  filterParams,
  perspective,
  stega,
}: DynamicFetchOptions & {
  sportSlug: string;
  filterParams: NewsArchiveSearchParams;
}) {
  const navResponse = await getCachedGlobalNavigation({ perspective, stega });
  const { divisions, conferences } = buildSportNewsFilterOptions(
    sportSlug,
    navResponse.data,
  );

  return (
    <NewsArchiveFilters
      variant="folder"
      sportSlug={sportSlug}
      divisions={divisions}
      conferences={conferences}
      initial={filterParams}
    />
  );
}
