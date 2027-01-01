# RFC 0001: External REST API (`apps/api`)

- **Status:** Draft
- **Author:** @colinkey
- **Date:** 2026-12-21

## Summary

Introduce a standalone `apps/api` application served from an `api` subdomain (e.g. `https://api.redshirtsports.com`) to expose read-only college sports data (sports, divisions, conferences, schools, and rankings) to external partners.

This API is intentionally decoupled from `apps/web`'s internal endpoints and existing unauthenticated `/api/v1/` routes. It requires API-key authentication via `Authorization: Bearer`, enforces per-key rate limiting, uses a consistent `{ data }` response envelope with pagination on list endpoints, and uses sport-scoped resource routes with query-parameter filters.

## Motivation

- There are currently no partner integrations to migrate, so the new API contract can be chosen deliberately rather than preserving an earlier partner contract. The existing public rankings endpoints see very little traffic and will be deprecated once this API is live.[^answers]
- Existing public JSON endpoints live inside `apps/web/app/api/v1/` (e.g. `docs/rankings-api.md`), are unauthenticated, rate-limited by IP, and tightly coupled to `apps/web`.
- External partners need a predictable, documented contract for traversing the college sports hierarchy (`sport → division → conference → school`) plus published rankings without depending on internal web routes.
- Keeping the external API in its own app lets us apply stricter auth, rate limiting, caching, and versioning independently of `apps/web`.

## Non-goals

- Replacing or breaking the existing unauthenticated `/api/v1/college/[sport]/rankings/` endpoints in `apps/web` as part of this rollout. They will be deprecated once the new API is live (see [Legacy endpoints](#legacy-endpoints)).
- Arbitrary filtering / search (`?q=...`, field selectors) in v1. Explicit division, subdivision, conference, poll, and rankings-date filters are in scope.
- Exposing internal CMS asset blobs (e.g. Sanity `image` jsonb) in v1 responses.
- Write operations (POST/PUT/DELETE) or voter/admin endpoints.
- Rankings history under `/v1/schools/{school}/rankings` in v1 (route space is reserved, implementation deferred).

## Architecture

### Runtime & monorepo fit

- **Location:** `apps/api` (picked up automatically by `pnpm-workspace.yaml`'s `apps/*` glob and Turborepo).
- **Framework:** **Hono** (lightweight, web-standard HTTP framework running on Node/Vercel Functions).
  - Chosen for explicit routing/middleware and independence from React and Next's request/cache lifecycle. Lower runtime cost is not an assumed or measured benefit.
  - **`server-only` boundary:** `@redshirt-sports/db` only imports `server-only` in `packages/db/src/queries/index.ts` (which throws in plain Node without `--conditions react-server`). `apps/api` will import individual query modules via direct subpath exports in `packages/db/package.json` (e.g. `./queries/public-catalog`, `./queries/api-keys`, `./queries/rankings`), bypassing the barrel `index.ts` while keeping the `server-only` guard intact for `apps/web` and `apps/admin`.
  - **Build:** bundle TypeScript and workspace query dependencies to Node ESM with esbuild. Subpath exports alone do not make extensionless TypeScript imports executable by Node. Keep `postgres` external; neither a `server-only` alias nor a global `react-server` condition is needed. Build separate Hono/Vercel and standalone Node entry points; only the latter starts a listener.
  - **Hosting:** use Vercel's Hono support with a default-exported app, served from `api.<domain>`. Keep the standalone Node entry point for local/portable execution. Verify the actual Vercel artifact in a preview deployment before launch.[^hono]
  - **Build isolation:** add `apps/api/vercel.json` with the dependency-aware affected-package `ignoreCommand` pattern already used by `apps/web`, targeting `@redshirt-sports/api`. API/shared-dependency changes must build; unrelated app-only changes must skip. Keep production and preview Redis namespaces separate. All apps writing to the same dataset must use the same explicit API-cache namespace; isolate preview stacks from one another rather than deriving incompatible namespaces from each app's deployment ID. Previews must not perform writes against production databases.

### Alternatives and monitoring

An API-only Next app would reuse our Next/Sentry setup and `next/cache`, but would retain the framework coupling this app is intended to avoid. Keeping routes in `apps/web` would require even less infrastructure, but would not provide independent deployment and middleware. Hono is the preferred tradeoff; we accept responsibility for data caching and Node instrumentation rather than importing Next-specific readers.

`packages/observability/server.ts` imports `@sentry/nextjs` and cannot be reused as Hono's initializer.[^observability] Use `@sentry/node` at the same SDK release line, initialized before the app loads, with its supported Hono integration/middleware. Bundling can affect automatic instrumentation, so verify request context and single-event capture against the built entry points rather than assuming instrumentation survives the bundle.[^sentry]

- Capture unexpected errors and dependency failures; expected `400`/`401`/`404`/`429` responses are not exception events.
- Record request ID, route template, status, duration, cache outcome, and dependency-failure category. Return the request ID in `X-Request-ID` for support.
- Explicitly exclude Authorization/cookies, raw API keys and hashes, request bodies, IP addresses, and SQL parameter values from events/logs. A standard header helps tooling but is not a substitute for tested redaction. Key IDs may be used for internal diagnostics.
- Sentry failure must not fail an otherwise valid response. Start without performance tracing; add sampling only when needed. Use structured server logs when a local DSN is unset; require monitoring configuration for production launch.

### Domain model constraint

In `packages/db/src/schema.ts`, the division/conference/school hierarchy is **sport-dependent**:

- `divisions` holds both Classifications (`isSubdivision` false/null) and Sport Subgroupings/subdivisions (`isSubdivision = true`, linked via `parentDivisionId`).
- A conference can compete in different subdivisions depending on the sport (`conference_sport_subdivisions`: e.g., Big Sky football → `fcs`, Big Sky basketball → `mid-major`).
- For each school conference affiliation in a sport, select the effective **subdivision** from the school's `subdivisionOverrideId`, then the conference's sport-specific subdivision, otherwise `null`.
- When a subdivision is selected, the effective **division** is that subdivision's parent classification. Only when there is no subdivision does it come from `conferences.divisionId`. Never combine an override with an unrelated conference division. Unresolvable parents or invalid sport/subdivision mappings are data-integrity failures, not a reason to silently fall back to another placement.
- Conference placement follows the same rule without school overrides. A school can legitimately have a different subdivision from its conference; filtering schools by conference must not first require the conference itself to match the school's subdivision.

Sport-dependent collection routes are scoped under `/{sport}/`, with placement selected through query filters rather than positional path segments. Return separate `division` and nullable `subdivision` fields. `division=d1` includes all D1 placements, whether FBS, FCS, basketball subgroupings, or no subdivision; `subdivision=fcs` includes only FCS placements.

Studio already separates governing bodies, classifications, and sport subgroupings. Existing sync projections map classifications and subgroupings into Postgres `divisions`, retaining the subgrouping's parent; the API does not need a governing-body table or filter.[^placement] FBS/FCS are official NCAA football subdivisions; mid-major/power-conferences are unofficial basketball groupings used by this site, not NCAA designations. In v1 this distinction is documented here and in the public API docs rather than adding a metadata field.

Use `division` as the public term for a classification, including `naia` alongside `d1`, `d2`, and `d3`. NAIA is not an NCAA division; the common filter groups the classifications already used in Studio. Do not add a `governingBody` filter.

NAIA is held out of the launch until its data coverage improves: omit NAIA from division lists and from school and conference affiliations, and return `400 INVALID_FILTER` for `division=naia`.

`getSchoolPlacement` is a useful precedent for separate fields, but currently takes the division from the conference even when an override is present. Do not import the recruitment module into the public API or silently change recruitment snapshots as part of this work; implement and test the public placement rules in the public query module.[^recruitment]

## Authentication & Rate Limiting

### API key header

All `/v1/*` endpoints require:

```http
Authorization: Bearer <api-key>
```

- Missing, malformed, unknown, or revoked keys return `401 Unauthorized` with `{ "error": "Unauthorized", "code": "UNAUTHORIZED" }`.
- Expired keys return the same `401` response; authentication failures do not reveal which condition failed. Include `WWW-Authenticate: Bearer` on `401` responses.
- Use the standard Authorization header rather than a custom header for tooling compatibility and standard secret-redaction support. The bearer token is an opaque API key, not a JWT.
- `/health` is unauthenticated for uptime/platform checks.

### Key storage

Add an `api_keys` table in Postgres (`packages/db/src/schema.ts`):

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `text` PK | UUID |
| `name` | `text` | Partner / integration label |
| `key_prefix` | `text` | Short non-secret prefix for identification/logs |
| `key_hash` | `text` unique | SHA-256 hash of the raw key |
| `rate_limit_per_min` | `integer` | Positive per-key limit (default `120`); enforce a database check |
| `created_by` | `text` not null | Existing admin user ID, assigned from the authenticated admin session; retained for audit |
| `expires_at` | `timestamptz` null | Optional expiry; null means no scheduled expiry |
| `revoked_at` | `timestamptz` null | Soft revoke without losing audit history |
| `last_used_at` | `timestamptz` null | Best-effort usage tracking |
| `created_at` | `timestamptz` | |
| `updated_at` | `timestamptz` | |

- Generate each key from at least 32 cryptographically random bytes, with a recognizable non-secret prefix. Raw keys are never stored or logged and are shown once at issuance.
- Look up by the unique hash and require `revoked_at IS NULL` and `expires_at IS NULL OR expires_at > database current time`. There is no application-level secret equality comparison requiring `timingSafeEqual`.
- Enable RLS in both the Drizzle definition and generated migration. Revoke table access from `PUBLIC`, `anon`, and `authenticated`; do not add browser-accessible policies. Use trusted server connections for API/admin operations, with only the grants those operations require. Never put key material in Sanity or a public client.
- Keep `created_by` as an audit identifier even if the user is later deleted; do not cascade-delete API keys or require a still-existing user to read the audit record. Expiry is validated at issuance and enforced during every authentication check; no expiry scheduler is needed.
- Authenticate every request against the primary database, with no key-lookup cache. After a revocation commits, subsequent authentication checks must reject the key; requests already authenticated may finish.
- Reconsider key-lookup caching only if measurements show that database lookup cost is problematic. Any future proposal must explicitly address revocation delay.

### Admin UI for API key management

Add an API keys management section in `apps/admin` so admins can manage partner integrations without CLI access:

- List existing keys (name, `key_prefix`, rate limit, creator, expiry, `last_used_at`, `created_at`, status: active/revoked/expired).
- Issue a new key (choose name, optional rate limit and expiry; assign creator server-side; display the raw key **once** with a copy action).
- Revoke an active key (sets `revoked_at`, preserving history).
- Update a key's rate limit override (optional nice-to-have).

Reuses `apps/admin`'s existing auth/admin gating and `@redshirt-sports/db` queries.

### Request order and rate limiting

For `/v1/*`: pre-auth IP limit → Bearer syntax validation → primary-DB authentication → per-key limit → filter validation → data cache/query → response. Neither a cache hit nor an unknown route bypasses authentication. `/health` stays dependency-free liveness.

- Use Upstash sliding windows with separate environment-scoped prefixes. Start with **600 requests/minute per IP** before any key lookup and **120 requests/minute per key** by default. Both count cache hits. The IP ceiling is an abuse guard shared by clients behind a NAT; custom key limits do not bypass it, so revisit both ceilings together for higher-volume consumers.
- Obtain IPs only from the trusted runtime: Vercel's overwritten client-IP header on Vercel, the socket address for direct Node. Do not trust arbitrary forwarded headers in standalone deployments; a reverse-proxy deployment needs an explicit trust configuration. Normalize/validate addresses and use a shared unknown-IP bucket if the runtime cannot supply one.[^vercel-ip]
- Construct/reuse one limiter per distinct configured key limit, with its own limit-specific prefix, then call it with the key ID. Do not use `dynamicLimits`/`setDynamicLimit` for per-key overrides: that setting affects the whole limiter. Changing a configured limit starts a new limit-specific bucket.[^upstash]
- A confirmed limit returns `429` with `code: RATE_LIMITED` and integer `Retry-After` seconds, rounded up with a minimum of one. Redis failures/timeouts return `503 SERVICE_UNAVAILABLE`, not an allowed request. Upstash can return success on timeout, so explicitly handle its timeout result as a dependency failure rather than relying only on thrown errors.[^upstash]
- API keys, their hashes, and Authorization headers never become Redis identifiers. Do not enable IP-level analytics that persist raw client addresses for this API.

### Usage tracking

`last_used_at` is approximate usage information, not an authorization input. After a request passes both limits and authentication, use a Redis `SET NX` gate with a 60-second TTL keyed by key ID. Only the gate winner attempts a conditional DB update when the stored timestamp is older than 60 seconds. This limits attempts across instances, not just actual writes. Complete that small best-effort operation within the request/platform lifecycle; do not fire an untracked promise. Tracking failures are reported but do not fail the response, roll back a revocation, or enable a key. The gate expires naturally if the write fails.

### CORS & Caching

- Server-to-server only for v1: no browser CORS grant. A browser application must call through its own server rather than expose a key.
- `Cache-Control: private, no-store` by default while auth is per-key.
- Immediate revocation takes priority over caching authentication results. Shared data caching never replaces the per-request authentication check.

### Shared data cache and invalidation

Use the existing Upstash service as a shared, cache-aside store, not Next's cache or a per-process response cache. Cache successful public DTOs only, including a collection's data and pagination total together. Do not cache errors, authentication, response headers, or `last_used_at`.

| Cached data | TTL |
| --- | --- |
| Catalog collections/details | 300 seconds |
| Rankings, poll discovery, available years/weeks | 300 seconds |

- Keys include API contract version, deployment/environment namespace, a shared data-generation token, resource, and canonical validated parameters (including defaults, filters, pagination, and normalized week aliases). Never include a partner credential. All v1 keys see the same public dataset.
- Start with one generation token for all API data in that environment. Rotate it after a relevant committed write; no key scan/delete is needed. Readers capture the token before querying and write only under that token, so an old in-flight read cannot refill the new generation. Missing tokens are initialized atomically with a fresh unique token, never a reused default. Old entries expire by TTL. Coarse invalidation is intentional at this scale; finer-grained tags are deferred.
- Rotate after manual publish, republish, unpublish, automatic publishing, poll metadata changes, and catalog sync/load changes (sports, classifications, subdivisions, conferences, schools and affiliations). Manual admin actions and the web cron are separate publish callers and both must participate. Existing `rankingsInvalidationTags`/Next revalidation alone cannot invalidate Upstash entries.[^publishing]
- Share only framework-independent cache-key/invalidation code between the server apps, using the existing Redis credentials. Call invalidation after commit, within an awaited operation or a supported lifecycle hook. Do not have admin import the Hono app or add a public cache-purge endpoint.
- If cache reads/writes fail after rate limiting succeeded, query Postgres and return the normal result. If invalidation fails after a DB commit, report the failure without claiming the write rolled back; TTLs (the backstop to generation rotation) provide bounded eventual freshness, not immediate data consistency. In-flight reads and failed invalidation may briefly serve a prior generation. Immediate **key revocation** is unaffected because authentication is uncached.

## Route Design

Base URL: `https://api.redshirtsports.com`

Routes identify resources; query parameters select placement and rankings dates. A path segment must not mean a division on one route and a conference on another:

```http
GET /health                                          # unauthenticated liveness check

GET /v1/sports

GET /v1/{sport}/divisions
GET /v1/{sport}/divisions/{division}
GET /v1/{sport}/subdivisions
GET /v1/{sport}/subdivisions/{subdivision}

GET /v1/{sport}/conferences
GET /v1/{sport}/conferences/{conference}           # by ID or slug

GET /v1/{sport}/schools

GET /v1/schools/{school}                             # single school info by ID or slug

GET /v1/{sport}/polls
GET /v1/{sport}/polls/{poll}/years
GET /v1/{sport}/polls/{poll}/weeks?year=2026

GET /v1/{sport}/rankings?poll=fcs                    # latest published rankings for a poll
GET /v1/{sport}/rankings?poll=fcs&year=2026&week=5    # specific season week
```

### Routing notes

- Single-school detail lives at `/v1/schools/{school}` because school identity is independent of sport; sport-specific affiliations are included in the detail response.
- Conferences support `division` and `subdivision` filters. Schools support `division`, `subdivision`, and `conference` filters. Subdivisions support a parent `division` filter. Scope filters use slugs. Omitted filters do not narrow the collection; supplied filters combine with AND semantics on the **same affiliation**, not different affiliations of a school.
- Examples: `GET /v1/football/conferences?division=d1&subdivision=fcs` and `GET /v1/football/schools?subdivision=fcs&conference=big-sky-conference`. Existing conference slugs are kept, since site URLs use them.
- When NAIA is enabled, it uses the same classification filter: `division=naia`. It does not require a separate governing-body filter or an artificial subdivision.
- Rankings require a `poll` filter. Omit both `year` and `week` for the latest published rankings, or supply both for a specific season week. Existing preseason/final-rankings week aliases remain supported. Missing required, malformed, repeated, or incompatible filters return `400` rather than silently changing the query scope.
- Date validation accepts four-digit years `1000`–`9999` and integer weeks `0`–`999`, with `preseason` normalized to `0` and `final-rankings` to `999`. Reject signs, fractions, exponent notation, and unknown aliases. Discovery and rankings use the same validation; valid dates without published rows do not imply that the calendar contains them.
- Reject unsupported query parameters, including `governingBody`. A subdivision in the wrong sport or under a different requested division is an invalid filter (`400`); valid filters with no matching data return an empty list (`200`). A known conference combined with a valid placement filter but no matching affiliation also returns an empty list.
- Public division lists contain parent classifications supported by conferences/affiliations in that sport, including D2/D3 when covered. Subdivision lists use `division_sports` for applicability. Do not treat that table as the complete list of divisions or exclude a parent just because it has subdivisions.
- School lists contain one item per school with an `affiliations` array restricted to that sport and the matching filters. School detail includes all known sport affiliations. Count and page distinct schools before expanding affiliations, and never choose an arbitrary conference when a school has multiple affiliations. Apply the same validated scope to the page query and total-count query in a consistent database snapshot.
- Resource routes are registered on Hono routers delegating to named handlers and shared query functions in `packages/db`.
- Future reserved path: `GET /v1/schools/{school}/rankings` for school rankings history.

### Public identifiers

- Use the Postgres `id` as the public `id` for schools, conferences, divisions, and subdivisions, consistently across collections, detail, nested references, and rankings. It is not tied to the CMS, and a normal Sanity re-sync keeps it because the upsert updates the existing row.
- Treat these IDs as permanent: do not delete and reload these tables with new IDs. IDs are specific to an environment.
- The keyless rankings API keeps returning the Sanity ID as `school.id`, so the two APIs differ until it is retired.
- School and conference detail accept the ID or the slug. Partners should store the ID; slugs are convenient human-readable lookups and may change.
- If an input matches one record's ID and another record's slug, return `400 AMBIGUOUS_IDENTIFIER` rather than choosing silently.

### Rankings discovery

- `/polls` lists a sport's public polls that have at least one published rankings week. Include inactive polls with published history; omit polls with no published data and all voter/admin configuration.
- `/polls/{poll}/years` lists `{ year }` values with published rows; `/polls/{poll}/weeks?year=...` lists `{ year, week }` using the same week metadata as rankings (`number`, `label`, `segment`, `weekKey`, `seasonType`, `weekNumber`). `year` is required on the weeks collection.
- Derive availability from `poll_rankings`, not calendar existence, ballot status, or scheduled publication. Only return weeks with published rows; no fabricated playoff gaps. A known poll with no public history is treated as unavailable (`404`); a public poll with no published weeks in a valid requested year returns an empty list.
- Sort years newest first and weeks in season-type/week order; rank the latest week by year, season type, then week number, not publication timestamp. A republished older week does not become the latest season week. Poll slugs are identifiers in their own right, not required to be division/subdivision slugs.[^rankings]

## Response & Error Contract

### Envelopes

- **Single resource:**

```json
{
  "data": { ... }
}
```

- **Paginated list:**

```json
{
  "data": [ ... ],
  "pagination": {
    "limit": 50,
    "offset": 0,
    "total": 128,
    "hasMore": true
  }
}
```

- **Error:**

```json
{
  "error": "<human-readable message>",
  "code": "INVALID_FILTER"
}
```

| Status | Stable codes | Meaning |
| --- | --- | --- |
| `400` | `INVALID_SPORT`, `INVALID_FILTER`, `INVALID_PAGINATION`, `INVALID_DATE`, `AMBIGUOUS_IDENTIFIER` | Invalid request; missing/unknown/repeated filters are invalid filters |
| `401` | `UNAUTHORIZED` | Missing, malformed, unknown, revoked, or expired Bearer API key |
| `404` | `NOT_FOUND` | Resource/path not found, or rankings not published |
| `429` | `RATE_LIMITED` | IP or per-key rate limit exceeded |
| `500` | `INTERNAL_ERROR` | Unexpected error, or a detail request for a record with broken required identity/placement |
| `503` | `SERVICE_UNAVAILABLE` | Authentication/query database or mandatory rate-limit dependency unavailable |

Codes are documented public values; messages are descriptive and may change. Do not return SQL, stack traces, credentials, or the reason a key is invalid. Apply the envelope to validation, unknown paths, and unexpected failures alike.

### Pagination

Supported on every list endpoint (`sports`, `divisions`, `subdivisions`, `conferences`, `schools`, `polls`, poll years/weeks):

- `limit`: integer, default `50`, min `1`, max `100`
- `offset`: integer, default `0`, min `0`
- Invalid values return `400`.
- Stable deterministic ordering (e.g. `name ASC, id ASC`) so pages do not skip or duplicate rows.
- Ordering is stable for an unchanged dataset, not a cross-request snapshot guarantee; concurrent editorial changes can move offset pages.

### Minimal v1 DTO shapes

- **Sport:** `{ slug, name, displayName }`
- **Division:** `{ id, slug, name }` — classifications only, never a subdivision mixed into this collection.
- **Subdivision:** `{ id, slug, name, division: { id, slug, name } }`
- **Conference:** `{ id, slug, name, shortName, abbreviation, division: { id, slug, name }, subdivision: { id, slug, name } | null }` — sport-specific placement.
- **School (list and detail):** `{ id, slug, name, shortName, abbreviation, nickname, affiliations: [{ sport, conference: { id, slug, name }, division: { id, slug, name }, subdivision: { id, slug, name } | null }] }`
- **Poll:** `{ slug, name }`; sport comes from the route. Years/weeks are described under discovery.
- **Rankings:** reuse the public rankings payload shape from `apps/web/features/rankings/rankings-api.ts` wrapped in `{ data }`, with the Postgres ID as `school.id`.

#### Rankings school ID

The rankings queries join on the Postgres school ID but only return the Sanity ID, as `_id`. Add `schoolId` (the Postgres ID) to the ranking rows in both row-mapping paths, as a field independent of `_id`. `_id` is unchanged because the web app relies on it. The shared pure mapper takes a `getSchoolId` option: it defaults to `row._id` for the keyless API, and `apps/api` passes `row.schoolId`. The response has a single `school.id` in both APIs. Remove the option once the keyless API is retired.

#### Nullable fields

- Public IDs, slugs, and required names are non-null, never an empty-string fallback. Lists skip a record with broken required identity or placement and report it to Sentry; only that record's detail route returns `500`. Exclude such records in the query, before pagination and totals, so page sizes and `total` stay correct. Catalog exposure is limited to the canonical published Sanity-backed records confirmed by the pre-launch audit; internal/unmapped records must not leak into it.
- `displayName`, `shortName`, `abbreviation`, and school `nickname` are nullable. Return explicit `null` rather than omit the field. No fabricated abbreviation/name is required just to expose a school.
- `subdivision` is explicitly `null` when none applies; `affiliations` is an array and may be empty on school detail. Known but unresolved required relationships fail integrity validation rather than masquerade as absent.
- Rankings preserve the existing pure mapper's behavior: school display strings can be empty when absent, school slug can be null, and others-receiving-votes rank is null. This exception is explicit; `school.id` is always present. Existing web API output is unchanged. Only the pure mapper is shared; site URL and app-specific caching are passed/owned separately.[^rankings]

## Proposed File Layout

```text
packages/db/
  package.json                                       # direct exports for pure utilities and API query modules
  src/
    schema.ts                                        # add api_keys table (+ migration)
    queries/api-keys.ts                              # lookup by key hash, list, create, revoke, touch lastUsedAt
    queries/public-catalog.ts                        # paginated catalog + single school queries
    queries/public-polls.ts                          # published-only polls, years, weeks
    utils/public-rankings.ts                         # pure shared mapping; site URL passed in

apps/api/
  package.json
  tsconfig.json
  vercel.json                                        # affected-package build skipping
  src/index.ts                                       # Vercel app export; no listener
  src/server.ts                                      # standalone Node listener
  src/app.ts                                         # app composition, /health, errors, /v1 mount
  src/instrumentation.ts                             # Node Sentry setup and redaction
  src/middleware/auth.ts                             # IP limit, Bearer authentication, key limit
  src/lib/pagination.ts                              # parsePagination, buildPaginatedResponse
  src/lib/resolve.ts                                 # resolve-or-fail query helpers
  src/lib/cache.ts                                   # shared Redis data-cache reads/fills
  src/routes/catalog.ts                              # registration only
  src/routes/rankings.ts                             # registration only
  src/routes/polls.ts                                # registration only
  src/handlers/                                     # named procedural handlers + focused validation

apps/admin/
  app/.../api-keys/                                  # admin UI to list, issue (show once), and revoke API keys

apps/admin/ and apps/web/
  publishing and catalog-sync callers                # rotate API cache generation after committed writes
```

Share the small framework-independent cache-generation helper/key definitions through an existing server package, not a new package. Keep Redis initialization in each app; do not couple database query modules to Hono or Next caching.

## Data Readiness: First Implementation Step

James's missing-slug and nullable-field counts came from a local copy, not verified production data.[^review] On 2026-12-27 a read-only audit using the configured `PROD_DATABASE_URL` could not connect (`ENETUNREACH`). No production counts were obtained and no data/schema changes were made. Production verification is still a launch blocker, not a completed RFC check.

### Audit and repair sequence

1. **Audit production read-only and published Sanity data.** Record source/date and aggregate counts for missing/blank/noncanonical/duplicate slugs, missing/duplicate/draft Sanity IDs, missing required names, and cross-school ID/slug collisions. Cover conferences, classifications/subdivisions, sports, and all public schools including schools in published rankings. Count nullable display fields separately; those are not blockers. Confirm full visibility rather than interpreting an RLS-filtered result as complete.
2. **Audit placement coverage.** Check classification parents, sport applicability, conference sport mappings, school overrides, dangling references, multiple affiliations per school/sport, and parent mismatches. Explicitly check D1 without a subdivision, D2/D3, and NAIA. Compare with published Sanity; an empty local mapping table does not prove production lacks data.
3. **Re-sync conference slugs.** No Sanity backfill is needed for them: all published conferences already have unique slugs, and the gap is in Postgres.[^answers] Repair any other published identities/relationships in Sanity, not only in Postgres. No production mutations occur merely by accepting this RFC.
4. **Sync idempotently in dependency order:** sports → classifications → subdivisions/applicability → conferences/sport mappings → schools/affiliations. Re-sync conferences once through the existing transactional upsert; the conference loader skips existing records, so it cannot do this as written. Report and resolve skipped/unloaded mappings instead of silently proceeding.[^loaders]
5. **Re-audit, then constrain.** Require non-null, nonblank, globally unique conference slugs and unique nonblank classification/subdivision slugs across the shared `divisions` table. Existing school Sanity-ID/slug uniqueness stays in place. Enforce required public-school identity at the catalog exposure boundary and repair every intended public school; do not make legitimate internal/unmapped records invalid by applying a blanket school `NOT NULL` migration without auditing their use. Repair incomplete canonical published records before launch.
6. **Test constraints against every writer and stage the migration.** Check Studio validation, admin loaders, and sync payloads before tightening constraints, so future null/duplicate writes fail clearly rather than break sync unexpectedly. Test generated migrations and backfills on a dedicated local database before requesting production application. Do not delete schools/conferences or change their IDs to resolve collisions.

The current projections preserve the classification/subdivision distinction without syncing a governing-body relationship; this is sufficient for the chosen filter contract. Only names/metadata and IDs needed by this API are exposed. Source records lacking required public identity are readiness failures, not permission to fabricate slugs.

## Implementation Plan

1. **Data prerequisites:** Complete the audit/backfill/sync/constraint sequence above before enabling public catalog endpoints. Keep production findings separate from local fixtures.
2. **DB contract:** Add API-key schema/security plus direct query exports, public catalog placement/filter queries, and published-only discovery queries. Share only the pure rankings mapper. DB queries use the existing pooler-safe client; no Next cache imports.
3. **Runtime and security:** Adapt the stashed Hono scaffold to the revised routes, named handlers, filter validation, Bearer auth, two-stage rate limits, expiry/creator fields, throttled tracking, stable errors, and Node monitoring. The stash is prior work to selectively reuse, not the contract to preserve.
4. **Data cache:** Add Redis DTO caching and after-commit generation rotation in every identified manual/automatic publishing, metadata, and catalog-sync/load path. Do not treat existing web revalidation as completion of API invalidation.
5. **Verification and deployment:** Pass the acceptance checks below, deploy a preview through the real Hono/Vercel path, and verify build skipping. Production launch requires successful data audit, configured DB/Redis/Sentry, namespace isolation, `api` DNS, and no bot challenge on server-to-server requests.
6. **Admin UI (after API work):** Add issuance with one-time secret display, creator/expiry metadata, listing, and revocation using existing admin gating. Defer optional rate-limit editing and key rotation UI.
7. **Public docs:** Publish `docs/external-api.md` with filters, identifiers, nullability, unofficial groupings, freshness/limits, error codes, and discovery examples. Announce the legacy endpoint deprecation once the new API is live.

## Acceptance Checks

This RFC-only revision does not implement these checks. When implementation resumes, write focused failing tests before changing behavior; use existing regression tests for pure moves/renames.

- **HTTP contract:** cover every collection/detail/discovery route, Bearer errors, `WWW-Authenticate`, filter combinations/duplicates/unknown parameters, wrong-sport subdivisions, missing ranking date pairs, pagination past the end, `X-Request-ID`, and stable error codes. Mock DB/Redis boundaries here, not the handler logic.
- **Database integration:** use the dedicated integration database for placement override precedence, deriving override parents, D1 with and without subdivisions, D2/D3, excluded NAIA, unofficial basketball groupings, multi-affiliation schools, distinct counts, skipped broken records with correct totals, and ID/slug ambiguity. Include schema/RLS/privilege checks as `anon`/`authenticated`, positive limits, expiry and creator auditing; never run destructive fixtures against production.
- **Security and limiting:** invalid-key floods hit the IP limit before DB lookup; key-limit overrides do not affect another configured limit; Redis failure and Upstash timeout fail closed. A key rejected after revocation/expiry must stay rejected even with warm data caches, across app instances. Usage tracking is globally throttled and failures remain non-blocking. No raw credentials/IPs appear in Redis analytics or logs.
- **Cache:** normalized filters share keys; different filters/pages/environments do not. List items and totals are cached together. Exercise TTLs, cache outage fallback, failed invalidation reporting, missing generation initialization, and old in-flight cache fills. Verify manual publish/unpublish/republish, automatic publishing, discovery changes and catalog sync/load all rotate the generation after commit.
- **Runtime:** build and run both bundled entry points without global React conditions or `server-only` aliases. Health is dependency-free; `/v1` fails closed without valid credentials/dependencies. Verify a sanitized, single Sentry event for a deliberate preview `500` and no event for expected client errors. Confirm Next-specific query imports never enter the Hono bundle.
- **Server-to-server access:** a plain `curl` to the deployed API returns JSON, not a Vercel Security Checkpoint page.[^answers]
- **Existing behavior:** retain the web rankings payload and pure-mapper regression tests. No changes to legacy endpoint auth/CORS/routes or recruitment snapshot behavior in this implementation.

## Risks & Data Checks

- **Barrel re-imports in `packages/db`:** Subpath exports only bypass `server-only` as long as those individual query modules do not import from `src/queries/index.ts` or `next/*`.
- **Data and constraints:** production counts are unverified; backfills, legacy records, all sync writers, and schema tightening require explicit validation before launch.
- **Cache consistency:** database commit and Redis invalidation are not one transaction. TTL-bounded staleness on failure is an accepted v1 tradeoff, not an immediate-freshness guarantee; a durable invalidation queue is deferred unless failures justify it.
- **IP ceiling:** shared NAT/proxy clients can hit the coarse pre-auth limit even when individual keys remain under their quotas. Measure before raising partner traffic or key limits.
- **Deployment wiring:** verify the Vercel Hono bundle, DB pooler access, Redis/Sentry configuration, preview isolation, build skipping, and DNS before launch.

## Legacy endpoints

Deprecate the keyless rankings API once this API is live. Vercel showed 12 requests from November 29 to December 29, 2026: six received a `429`, and most of the rest looked like manual testing. That window does not cover earlier in the season, but no consumer is known to rely on it.[^answers] The timeline and any notice period are decided at deprecation time; the endpoints are unchanged until then.

## References

[^hono]: [Hono on Vercel](https://hono.dev/docs/getting-started/vercel).
[^observability]: [Current Next-specific Sentry initializer](../packages/observability/server.ts) and [data-collection policy](../packages/observability/data-collection.ts).
[^sentry]: [Sentry's runtime SDK/Hono integration and bundling considerations](https://docs.sentry.io/platforms/javascript/guides/hono/).
[^placement]: [Sanity classification, conference and subdivision sync projections](../packages/sanity/src/queries.ts#L1186-L1297) and [Studio's classification model](../apps/studio/schemaTypes/documents/classification.ts).
[^recruitment]: [Existing recruitment placement reader](../packages/db/src/queries/recruitments.ts#L167-L230).
[^vercel-ip]: [Vercel's trusted client-IP headers](https://vercel.com/docs/headers/request-headers#x-forwarded-for).
[^upstash]: [Upstash multiple limits, global dynamic limits, and timeout behavior](https://upstash.com/docs/redis/sdks/ratelimit-ts/features).
[^publishing]: [Manual publish/unpublish callers](../apps/admin/features/rankings/rankings-actions.ts), [automatic publishing](../apps/web/app/api/cron/rankings/route.ts), and [existing web-only invalidation](../apps/admin/features/rankings/revalidate-web-rankings.ts).
[^rankings]: [Published rankings/latest readers](../packages/db/src/queries/rankings.ts) and [existing public rankings contract](../docs/rankings-api.md).
[^loaders]: [Admin loaders, including insert-only conferences](../apps/admin/features/data-loaders/data-loaders-actions.ts), [transactional conference upsert](../packages/db/src/queries/conferences.ts), and [school/conference sync handlers](../apps/web/app/api/webhooks/sanity/).
[^review]: [James's review on PR #392](https://github.com/Redshirt-Sports/redshirt-sports/pull/392#pullrequestreview-6453043312).
[^answers]: [James's answers on PR #392](https://github.com/Redshirt-Sports/redshirt-sports/pull/392#issuecomment-8224628873).
