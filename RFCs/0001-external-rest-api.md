# RFC 0001: External REST API (`apps/api`)

- **Status:** Draft
- **Author:** @colinkey
- **Date:** 2026-12-20

## Summary

Introduce a standalone `apps/api` application served from an `api` subdomain (e.g. `https://api.redshirtsports.com`) to expose read-only college sports data (sports, divisions, conferences, schools, and rankings) to external partners.

This API is intentionally decoupled from `apps/web`'s internal endpoints and existing unauthenticated `/api/v1/` routes. It requires API-key authentication via `X-Redshirt-API-Key`, enforces per-key rate limiting, uses a consistent `{ data }` response envelope with pagination on list endpoints, and models routes hierarchically by sport.

## Motivation

- Existing public JSON endpoints live inside `apps/web/app/api/v1/` (e.g. `docs/rankings-api.md`), are unauthenticated, rate-limited by IP, and tightly coupled to `apps/web`.
- External partners need a predictable, documented contract for traversing the college sports hierarchy (`sport → division → conference → school`) plus published rankings without depending on internal web routes.
- Keeping the external API in its own app lets us apply stricter auth, rate limiting, caching, and versioning independently of `apps/web`.

## Non-goals

- Replacing or breaking the existing unauthenticated `/api/v1/college/[sport]/rankings/` endpoints in `apps/web`.
- Arbitrary filtering / search (`?q=...`, field selectors) in v1 — can be added later once core routes are in use.
- Exposing internal CMS asset blobs (e.g. Sanity `image` jsonb) in v1 responses.
- Write operations (POST/PUT/DELETE) or voter/admin endpoints.
- Rankings history under `/v1/schools/{school}/rankings` in v1 (route space is reserved, implementation deferred).

## Architecture

### Runtime & monorepo fit

- **Location:** `apps/api` (picked up automatically by `pnpm-workspace.yaml`'s `apps/*` glob and Turborepo).
- **Framework:** Minimal **Next.js App Router** API-only app (no React UI, only route handlers under `src/app/`).
  - Plugs directly into `@redshirt-sports/db` (which depends on `server-only` and `@t3-oss/env-nextjs`) with no shims or package refactors.
  - Matches how `apps/web` and `apps/admin` deploy on Vercel (bind to `api.<domain>`).
  - We can migrate the handler layer to Hono or another runtime later without changing the external HTTP contract or DB query layer.

### Domain model constraint

In `packages/db/src/schema.ts`, the division/conference/school hierarchy is **sport-dependent**:

- `divisions` holds both Classifications (`isSubdivision` false/null) and Sport Subgroupings/subdivisions (`isSubdivision = true`, linked via `parentDivisionId`).
- A conference can compete in different subdivisions depending on the sport (`conference_sport_subdivisions`: e.g., Big Sky football → `fcs`, Big Sky basketball → `mid-major`).
- A school's effective division for a sport resolves in order:
  1. `school_conference_affiliations.subdivisionOverrideId`
  2. `conference_sport_subdivisions.subdivisionId`
  3. `conferences.divisionId`

Because of this, collection and nested hierarchy routes are scoped under `/{sport}/`.

## Authentication & Rate Limiting

### API key header

All `/v1/*` endpoints require:

```http
X-Redshirt-API-Key: <api-key>
```

- Missing, malformed, unknown, or revoked keys return `401 Unauthorized` with `{ "error": "..." }`.
- `/health` is unauthenticated for uptime/platform checks.

### Key storage

Add an `api_keys` table in Postgres (`packages/db/src/schema.ts`):

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `text` PK | UUID |
| `name` | `text` | Partner / integration label |
| `key_prefix` | `text` | Short non-secret prefix for identification/logs |
| `key_hash` | `text` unique | SHA-256 hash of the raw key |
| `rate_limit_per_min` | `integer` | Optional per-key override (default `120`) |
| `revoked_at` | `timestamptz` null | Soft revoke without losing audit history |
| `last_used_at` | `timestamptz` null | Best-effort usage tracking |
| `created_at` | `timestamptz` | |
| `updated_at` | `timestamptz` | |

- Raw keys are never stored in the database; only shown once at issuance.
- Hash comparison uses `crypto.timingSafeEqual`.

### Rate limiting

- Upstash Redis sliding window (matching `apps/web/server/ratelimit.ts`), keyed by `api_key.id` instead of client IP.
- Default limit: **120 requests/minute per key**.
- Over limit returns `429 Too Many Requests` with `{ "error": "..." }` and `Retry-After`.

### CORS & Caching

- Default to server-to-server (no wildcard `Access-Control-Allow-Origin: *` unless a browser-based partner requires it).
- `Cache-Control: private, no-store` by default while auth is per-key.

## Route Design

Base URL: `https://api.redshirtsports.com`

Routes are sport-scoped and pluggable at each level of the hierarchy:

```http
GET /health                                          # unauthenticated liveness check

GET /v1/sports

GET /v1/{sport}/divisions
GET /v1/{sport}/divisions/{division}

GET /v1/{sport}/conferences
GET /v1/{sport}/conferences/{division}
GET /v1/{sport}/conferences/{division}/{conference}

GET /v1/{sport}/schools
GET /v1/{sport}/schools/{division}
GET /v1/{sport}/schools/{division}/{conference}

GET /v1/schools/{school}                             # single school info (slug or id)

GET /v1/{sport}/rankings/{division}                  # latest published rankings
GET /v1/{sport}/rankings/{division}/{year}/{week}    # specific season week
```

### Routing notes

- Single-school detail lives at `/v1/schools/{school}` (not `/v1/{sport}/schools/{school}`) so `{segment}` under `/v1/{sport}/schools/` unambiguously means `{division}` slug.
- Nested routes (`/divisions`, `/conferences`, `/schools`) can be implemented with Next.js optional catch-all handlers (`[[...segments]]/route.ts`) delegating to shared query functions in `packages/db`.
- Future reserved path: `GET /v1/schools/{school}/rankings` for school rankings history.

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
  "error": "<human-readable message>"
}
```

| Status | Meaning |
| --- | --- |
| `400` | Invalid sport, division, year, week segment, or pagination param |
| `401` | Missing, invalid, or revoked `X-Redshirt-API-Key` |
| `404` | Resource not found (or unpublished rankings week) |
| `429` | Per-key rate limit exceeded |
| `500` | Unexpected server error |

### Pagination

Supported on every list endpoint (`sports`, `divisions`, `conferences`, `schools`):

- `limit`: integer, default `50`, min `1`, max `100`
- `offset`: integer, default `0`, min `0`
- Invalid values return `400`.
- Stable deterministic ordering (e.g. `name ASC, id ASC`) so pages do not skip or duplicate rows.

### Minimal v1 DTO shapes

- **Sport:** `{ slug, name, displayName }`
- **Division:** `{ id, slug, name, isSubdivision, parentSlug }`
- **Conference:** `{ id, slug, name, shortName, abbreviation, division: { slug, name } }`
- **School (list item under `/{sport}/schools/...`):** `{ id, slug, name, shortName, abbreviation, nickname, conference: { slug, name }, division: { slug, name } }`
- **School (detail under `/v1/schools/{school}`):** `{ id, slug, name, shortName, abbreviation, nickname, affiliations: [{ sport, conference: { slug, name }, division: { slug, name } }] }`
- **Rankings:** reuse the public rankings payload shape from `apps/web/lib/rankings-api.ts` wrapped in `{ data }`.

## Proposed File Layout

```text
packages/db/src/
  schema.ts                                          # add api_keys table (+ migration)
  queries/api-keys.ts                                # lookup by key hash, touch lastUsedAt
  queries/public-catalog.ts                          # paginated catalog + single school queries

apps/api/
  package.json
  tsconfig.json
  next.config.ts
  src/lib/auth.ts                                    # X-Redshirt-API-Key validation + rate limit
  src/lib/http.ts                                    # parsePagination, jsonOk, jsonList, jsonError, withApiAuth
  src/app/health/route.ts
  src/app/v1/sports/route.ts
  src/app/v1/schools/[school]/route.ts
  src/app/v1/[sport]/divisions/[[...segments]]/route.ts
  src/app/v1/[sport]/conferences/[[...segments]]/route.ts
  src/app/v1/[sport]/schools/[[...segments]]/route.ts
  src/app/v1/[sport]/rankings/[division]/route.ts
  src/app/v1/[sport]/rankings/[division]/[year]/[week]/route.ts
```

## Implementation Plan

1. **DB layer:** Add `api_keys` table + Drizzle migration, `queries/api-keys.ts`, and `queries/public-catalog.ts`. Add unit tests covering division resolution precedence (`subdivisionOverrideId` → `conference_sport_subdivisions` → `conferences.divisionId`) and pagination bounds.
2. **App scaffold:** Create `apps/api` with Next.js config, `withApiAuth`, `parsePagination`, response helpers, and `/health`.
3. **Endpoints:** Wire `/v1/*` handlers reusing `packages/db` rankings and catalog queries, plus route validation tests (`400`, `401`, `404`).
4. **Ops & docs:** Add a small script to mint/revoke API keys and publish `docs/external-api.md`.

## Risks & Data Checks

- **Slug uniqueness:** `schools.slug` and `sports.slug` have `unique()` constraints in `packages/db/src/schema.ts`, while `divisions.slug` and `conferences.slug` currently do not. Verify production data for null/duplicate slugs and add constraints if safe before relying on slug lookups.
- **Unlisted/legacy divisions:** Confirm which `divisions` rows should be exposed externally (e.g. only active Browse Scopes / divisions tied to `division_sports` vs raw parent classifications).
- **Deployment wiring:** Vercel project setup, environment variables (DB URL, Upstash Redis credentials), and DNS for the `api` subdomain.

## Open Questions

1. Should `GET /v1/{sport}/divisions` return only active Browse Scopes for that sport (e.g. `fbs`, `fcs`, `d2`, `d3`), or also parent classifications (e.g. `d1`)?
2. Should `GET /v1/schools/{school}` accept both `slug` and `id`, or canonical `slug` only?
3. Should we share the rankings mapping helper (`apps/web/lib/rankings-api.ts`) via a workspace package so `apps/web` and `apps/api` stay in sync?
4. Do any initial partners need browser-side CORS, or is server-to-server sufficient for v1?
5. Do we want an admin UI or just a CLI script for issuing/revoking API keys in v1?
