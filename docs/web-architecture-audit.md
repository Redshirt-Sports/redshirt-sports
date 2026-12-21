# apps/web architecture audit

Review of `apps/web` against the nextjs-app-architecture conventions (the ones `apps/admin` now follows), December 2026. The restructure has since been done; see [What was done](#what-was-done) for where it differs from the plan below.

## Verdict

The parts that are hard to get right are already right: caching, invalidation, draft preview and the static shell. What's missing is **structure**. Pages hold their reads and their UI, the reads live in a flat `lib/` with nothing marking them server-only, and the components sit in a flat `components/` grouped only loosely by domain. The work is mostly moving code into feature folders and slimming pages, not changing behaviour.

| Area                                  | State                                                                                                                                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cache Components, Partial Prefetching | On (`cacheComponents`, `partialPrefetching`), Sanity's cache life as the default                                                                                                                                   |
| Cache tags and invalidation           | Good. Tags come from the db package (`rankings`, `ratings`, `bowls`, `brackets`, `portal`, per-entity tags); admin writes and the crons clear them through `/api/revalidate-tags` with `revalidateTag(tag, "max")` |
| Cache lifetimes                       | Good. Tag-cleared reads keep a week (`stale` 5 min); untagged ones (`search`, `tweet`, school search) are shorter                                                                                                  |
| Draft preview                         | Deliberate three-layer pattern (`lib/draft-cache.tsx`): published pages render into the static shell, draft mode moves into Suspense                                                                               |
| Server-only guards                    | Missing. None of the 12 `lib/*-data.ts` read files imports `server-only`. Client components import only their types today, so nothing leaks yet, but nothing would stop it                                         |
| Pages compose, never fetch            | Mostly not. 25 of 48 pages call Sanity, the database or a loader from the page file                                                                                                                                |
| Feature components get plain values   | 15 pages hand raw `params` to a component                                                                                                                                                                          |
| Feature folders                       | None. 185 components in `components/`, 91 files in `lib/`                                                                                                                                                          |

## The one design decision: draft-aware pages

The skill says pages are synchronous and resolve params with `params.then()`. Twenty web pages instead call `draftAwarePage(...)` or `draftAwareParamsPage(...)`, and the five without params (`/`, `/about`, `/contact`, `/college/teams`, `/rankings/methodology`) are `async` so they can check `draftMode()` before any Suspense. That is how a published page lands whole in the static shell while a draft preview streams.

**Recommendation: keep the helpers, slim what they render.** The skill allows a small route-local helper that exists to place a boundary around a request API, and that is exactly what these do. What should change is the `render` callback: today it holds the page's reads and markup (`renderSchoolTeamPage`, `CachedHomePage`, `renderSportRankingsIndex`). It should only hand plain values to a feature component:

```tsx
// app/college/teams/[slug]/page.tsx
export default function Page({ params }: PageProps<"/college/teams/[slug]">) {
  return draftAwareParamsPage(
    params,
    <TeamPageSkeleton />,
    ({ slug }, options) => <TeamPage slug={slug} {...options} />,
  );
}
```

`perspective` and `stega` stay as explicit props, as the Sanity Live pattern requires. They're plain values, so this doesn't break the "no route props in features" rule.

## Findings

Severity: **high** changes what a reader sees or could leak; **medium** is structure the skill requires; **low** is tidy-up.

### 1. Reads have no `server-only` guard (high)

All the read modules sit in `lib/` without `import "server-only"`: `rankings-data.ts`, `ratings/data.ts`, `bowl-data.ts`, `bracket-data.ts`, `portal-data.ts`, `post-lists.ts`, `ballots-page-data.ts`, `ballots-by-voter-data.ts`, `poll-history-data.ts`, `rankings-widget-data.ts`, `team-directory-data.ts`, `portal-hub.ts`. Seven client components import types from them (for example `components/rankings/ballots-matrix-panel.tsx` from `ballots-page-data`). A future value import would bundle database code into the browser with no build error.

**Fix:** move each into its feature as `<feature>-queries.ts` beginning with `import "server-only"`, and move the shared types into the db package or a type-only `<feature>-types.ts`.

### 2. Pages hold their reads and UI (medium)

| Page                                                                              | What's in the page file                                                                                       |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `(auth)/(vote)/vote/college/[sport]/[division]` (329 lines)                       | Auth, eligibility, about ten db and Sanity reads, a direct `client.fetch` (bypasses the cached Sanity helper) |
| `(auth)/(vote)/…/confirmation` (258)                                              | Ballot reads and the confirmation UI                                                                          |
| `search` (375)                                                                    | Search fetches, result counting, the whole results UI                                                         |
| `people/[slug]` (278)                                                             | Person, posts and roles reads; profile UI                                                                     |
| `college/teams/[slug]` (225)                                                      | School, news, ranking history and ratings reads; team UI                                                      |
| `legal/[slug]`, `[slug]`, `about`, `contact`                                      | Sanity reads, JSON-LD and the page body                                                                       |
| `/` (home)                                                                        | `CachedHomePage`: feed read, JSON-LD, layout                                                                  |
| Rankings index, division, week, ballots, by-voter, history, voters (129–178 each) | Render functions with reads inline                                                                            |

**Fix:** each page becomes static header + boundary + feature component. The reads move to `<feature>-queries.ts`, and the render function becomes a component with its `Skeleton` sibling.

### 3. Raw `params` passed into components (medium)

15 pages pass `params={params}` into a component that awaits it:

- Bowls (3) and playoffs (4): page-local `LatestBowls`-style components that await `params`, then call `lib/bowl-data`/`lib/bracket-data`
- Recruiting (2) and transfer portal (2) desk pages
- Player pages (4): `PlayerRoute params={params}` in `components/portal/player-route.tsx`
- Vote confirmation (1)

**Fix:** `params.then(({ sport, year }) => <BowlSeason sport={sport} year={year} />)` inside the page's Suspense, and the feature takes those plain values. Exactly what was done for admin's bowl and bracket detail pages.

### 4. Client state mirrored from the URL with effects (medium)

- `components/rankings/ballots-matrix-panel.tsx:200–206` copies `outliersFromUrl` and `receivingVotesFromUrl` into state with `useEffect`, so the switch shows the new value before the URL catches up. `useOptimistic` (or a transition plus `useSearchParams`) does this without the extra render and the risk of drifting.
- `components/portal/wire-view.tsx:555–580` reads `window.location.search` in an effect and writes back with `history.replaceState`. `useSearchParams` and `router.replace` inside a transition keep it in step with Next's router and the back button.

The other 19 components the scan flagged use effects legitimately (clocks, relative times, focus, localStorage, resize).

### 5. Small things (low)

- `PORTAL_CACHE_LIFE`, `CONTENT_CACHE_LIFE` and `RANKINGS_CACHE_LIFE` are the same `{ stale: 300, revalidate: 604800, expire: 2592000 }` defined three times. One shared profile (or a named `cacheLife` profile in `next.config.ts`) is enough.
- `lib/portal-submit.ts` is a `"use server"` file outside `actions/`. Move it next to the portal actions.
- Actions are fine on the rules that matter: each validates with zod, the signed-in ones call `auth()`, the public submission forms use rate limits and BotID. They just live in `actions/` instead of their features.

## Proposed feature folders

Each folder gets `<feature>-queries.ts` (`server-only`), `<feature>-actions.ts` (`"use server"`) where there are mutations, and `components/`. Cross-domain chrome stays shared.

| Feature            | From                                                                                                                                                                           | Routes                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `articles`         | `components/article`, `posts`, `news`, `article-card`, `article-feed`; `lib/article-*`, `post-lists`, `news-archive/`, `college-news-filters`, `sport-news-filters`            | `[slug]`, `college/news`, `college/[sport]/news/**`                                                       |
| `home`             | `components/home`; `lib/home-sections`                                                                                                                                         | `/` (composes articles, rankings and ads)                                                                 |
| `rankings`         | `components/rankings`, `rankings-widget*`; `lib/rankings*`, `poll-history-data`, `ballots-*`, `ballot-*`, `format-poll-points`; `utils/process-ballots`                        | `college/[sport]/rankings/**`, `rankings/methodology`                                                     |
| `voting`           | `components/ballot`, `forms/top-25`, `legacy-ballot`, `vote-form-wrapper`; `lib/require-poll-voter`, `ballot-eligible-schools`                                                 | `(auth)/(vote)/**`                                                                                        |
| `ratings`          | `components/ratings`; `lib/ratings/`                                                                                                                                           | `college/[sport]/ratings/**`, `ratings/methodology`                                                       |
| `bowls`            | `components/bowls`; `lib/bowl-data`, `bowl-json-ld`                                                                                                                            | `college/[sport]/bowls/**`                                                                                |
| `brackets`         | `components/bracket`; `lib/bracket-*`                                                                                                                                          | `college/[sport]/playoffs/**`                                                                             |
| `portal`           | `components/portal`; `lib/portal-*`, `player-address-cache`; `actions/submit-*`, `portal-school-search`; `server/submission-guard`                                             | `players/**`, `transfer-portal/**`, `college/[sport]/recruiting/**`, `college/[sport]/transfer-portal/**` |
| `teams`            | `components/teams`; `lib/team-directory-data`                                                                                                                                  | `college/teams/**`                                                                                        |
| `people`           | `components/people`; `lib/person-href`                                                                                                                                         | `people/[slug]`                                                                                           |
| `search`           | `components/search`, `search-bar`; `lib/search/`; `utils/search-*`                                                                                                             | `search`                                                                                                  |
| `pages`            | `components/about`, `contact`, `legal`                                                                                                                                         | `about`, `contact`, `legal/[slug]`                                                                        |
| shared (stays put) | `chrome`, `navbar*`, `footer`, `ads`, `json-ld`, `sanity-image`, `rich-text`, `providers`, `view-transitions`; `lib/draft-cache`, `sanity-fetch`, `seo`, `global-seo-settings` | layouts                                                                                                   |

`voting` is separate from `rankings` because it's behind sign-in, uncached and has its own actions; the published rankings are public and cached. `home` is a cross-domain page that composes other features without owning their reads.

## How I'd do it

It's one change with no visible effect, so it should land as one PR to keep Vercel builds down. In order:

1. **Guards first.** Add `server-only` to the read modules and fix the type imports. Small and catches mistakes during the moves.
2. **Move by feature**, one feature at a time, with the same scripted `git mv` + import rewrite used for admin. Each step keeps `tsc`, Biome and the tests green.
3. **Slim the pages.** Params pages to `params.then()`, draft-aware pages to the thin callback above, reads into queries files, skeletons next to their components.
4. **Fix the two URL-state components.**
5. **Check what users see:** `pnpm test:a11y`, the layout-shift spec and `next build`. The build's route table should still show every public page as a partial prerender (◐), and a published page's static shell shouldn't shrink. The instant-navigation testing API is already wired (`EXPOSE_TESTING_API`), so I'd add an `instant()` test for one route per feature to lock in what renders before data arrives.

Rough size: a little over twice admin's restructure (about 300 files moved, 48 pages touched).

## Not changing

- The caching strategy, the tags, the lifetimes and the revalidate route.
- `draftAwarePage`/`draftAwareParamsPage` themselves.
- API routes (`app/api/**`): they're route handlers, not pages.

## What was done

All five steps above, with these differences from the plan:

- **One queries file per read module, not one per feature.** Rankings has `rankings-queries.ts`, `poll-history-queries.ts`, `ballots-queries.ts`, `ballots-by-voter-queries.ts` and `rankings-widget-queries.ts`; portal has `portal-queries.ts`, `portal-hub-queries.ts` and `school-search-queries.ts`. Merging them broke 62 tests that mock one module while testing its neighbour. Each is still a `*-queries.ts` starting with `import "server-only"`. Portal's three actions files are kept apart for the same reason.
- **`article-page.ts` and `article-related.ts` aren't reads.** They're plain helpers, so they sit beside `articles-queries.ts` (which is `post-lists`) without `server-only`.
- **The transfer-portal wire keeps its effects.** It reads a shared link's filters after the static page renders, writes them back with `history.replaceState`, and fetches the JSON itself. `router.replace` would make every filter change a server round trip. Its effects sync an external system, which the rule allows.
- **The ballots matrix uses `useOptimistic`** for its two switches and the voter highlight, in place of state copied from the URL by effects.
- **Skeletons stay in their own files** where several components share one (`BowlSkeleton`, `BracketSkeleton`, `RatingsSkeleton`, `RankingsTabSkeleton`).
- **Coverage:** six page bodies that were excluded from the 100% gate as untested pages are still excluded, now at their feature paths (`vitest.phase1-coverage-excludes.ts`).
