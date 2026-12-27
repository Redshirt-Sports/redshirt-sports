"use client";

import { Button } from "@redshirt-sports/ui/components/button";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { archiveFilterHref } from "@/features/articles/archive-filter-href";
import type {
  CollegeNewsDivisionOption,
  CollegeNewsSport,
} from "@/features/articles/college-news-filters";
import { NewsArchiveFilterSelect } from "@/features/articles/components/news-archive-filter-select";
import type { NewsFilterConference } from "@/features/articles/components/news-archive-filters";
import {
  type NewsArchiveSearchParams,
  parseStoryTypeParam,
  STORY_TYPE_OPTIONS,
} from "@/features/articles/news-archive";

export function CollegeNewsArchiveFilters({
  sports,
  divisions,
  conferences,
  initial,
}: {
  sports: CollegeNewsSport[];
  divisions: CollegeNewsDivisionOption[];
  conferences: NewsFilterConference[];
  initial: NewsArchiveSearchParams;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [storyType, setStoryType] = useState(parseStoryTypeParam(initial.type));
  const [sort, setSort] = useState(initial.sort ?? "newest");
  const [query, setQuery] = useState(initial.q ?? "");

  // Picked here, applied together: nothing navigates until Apply, so a
  // keyboard or screen reader user can look through the options first.
  // Values are paths under /college ("football", "football/fcs",
  // "football/fcs/big-sky"), so the most specific one wins.
  const [sport, setSport] = useState("");
  const [division, setDivision] = useState("");
  const [conference, setConference] = useState("");
  const sportDivisions = sport
    ? divisions.filter((item) => item.sportSlug === sport)
    : divisions;
  const openConferences = conferences.filter(
    (item) =>
      (!sport || item.sportSlug === sport) &&
      (!division || `${item.sportSlug}/${item.divisionSlug}` === division),
  );

  const applyFilters = () => {
    const [sportSlug, ...section] = (conference || division || sport).split(
      "/",
    );
    router.push(
      archiveFilterHref({
        path: sportSlug
          ? ["/college", sportSlug, "news", ...section].join("/")
          : pathname,
        current: searchParams.toString(),
        storyType,
        sort,
        query,
      }),
    );
  };

  return (
    <div className="pt-5">
      <search aria-label="Filter stories">
        <form
          className="flex flex-wrap items-end gap-3 rounded-xl border bg-muted/40 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            applyFilters();
          }}
        >
          <NewsArchiveFilterSelect
            id="news-f-sport"
            label="Sport"
            value={sport}
            onValueChange={(value) => {
              setSport(value);
              setDivision("");
              setConference("");
            }}
            allLabel="All sports"
            options={sports.map((sport) => ({
              value: sport.slug,
              label: sport.name,
            }))}
          />
          <NewsArchiveFilterSelect
            id="news-f-div"
            label="Division"
            value={division}
            onValueChange={(value) => {
              setDivision(value);
              setConference("");
            }}
            allLabel="All divisions"
            options={sportDivisions.map((division) => ({
              value: `${division.sportSlug}/${division.slug}`,
              label: division.name,
            }))}
          />
          <NewsArchiveFilterSelect
            id="news-f-conf"
            label="Conference"
            value={conference}
            onValueChange={setConference}
            allLabel="All conferences"
            options={openConferences.map((conference) => ({
              value: `${conference.sportSlug}/${conference.divisionSlug}/${conference.slug}`,
              label: conference.name,
            }))}
          />
          <NewsArchiveFilterSelect
            id="news-f-type"
            label="Type"
            value={storyType}
            onValueChange={setStoryType}
            allLabel="All types"
            options={STORY_TYPE_OPTIONS}
          />
          <NewsArchiveFilterSelect
            id="news-f-sort"
            label="Sort"
            value={sort}
            onValueChange={setSort}
            allLabel="Newest first"
            includeAllOption={false}
            options={[
              { value: "newest", label: "Newest first" },
              { value: "oldest", label: "Oldest first" },
            ]}
          />
          <div className="grid min-w-56 flex-1 basis-56 gap-1">
            <label
              htmlFor="news-f-q"
              className="text-sm font-semibold text-muted-foreground"
            >
              Search headlines
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                id="news-f-q"
                type="search"
                placeholder="e.g. MVC, Week 7"
                className="border-input h-9 w-full rounded-md border bg-background pr-3 pl-8 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit" size="default" className="h-9">
            Apply
          </Button>
        </form>
      </search>
    </div>
  );
}
