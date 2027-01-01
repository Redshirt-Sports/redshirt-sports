# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Redshirt Sports is a college sports news website built as a Turborepo monorepo with Next.js apps and shared packages. The project uses Sanity CMS for content management, Postgres (via Drizzle ORM) for application data (ballots, rankings, etc.), and Clerk for authentication.

## Development Commands

### Building and Running

- `pnpm dev` - Start all apps in development mode (web on port 3000, admin on 3001, studio on default Sanity port)
- `pnpm build` - Build all apps and packages for production
- `pnpm lint` - Run Biome lint checks across all workspaces
- `pnpm check:types` - Run TypeScript type checks across all workspaces
- `pnpm check:format` - Run Biome format and lint checks on all files
- `pnpm test` - Run tests across all workspaces using Vitest
- `pnpm ci` - Run affected lint, typecheck, and test via Turborepo

### Workspace-Specific Commands

**Web App** (`apps/web`):

- `pnpm dev` - Next.js dev server on port 3000
- `pnpm test` - Run tests with Vitest
- `pnpm test:watch` - Run tests in watch mode
- `pnpm check:types` - Run Next.js typegen and TypeScript check

**Admin App** (`apps/admin`):

- `pnpm dev` - Next.js dev server on port 3001
- `pnpm test` - Run tests with Vitest
- `pnpm test:watch` - Run tests in watch mode

**Studio** (`apps/studio`):

- `pnpm dev` - Start Sanity Studio in development mode
- `pnpm build` - Build Sanity Studio and deploy schema
- `pnpm type` - Extract schema and generate TypeScript types
- `pnpm check:types` - TypeScript check

**Sanity Functions** (`apps/functions`, deployed by the root `sanity.blueprint.ts`):

- Each function lives in `apps/functions/<name>/`; runtime deps go in `apps/functions/package.json`
- From the repo root: `pnpm blueprints:plan` previews a deploy, `pnpm blueprints:deploy` applies it
- `.sanity/blueprint.config.json` is committed and links the repo to the "production" stack. Never run `blueprints init` without `--stack-id`: it creates a second stack, and every function then runs twice

**Database** (`packages/db` scripts, aliased at the repo root; the Supabase CLI folder is `supabase/` at the root, so run `supabase start` there):

- `pnpm db:generate` - Generate Drizzle migrations into `supabase/migrations`
- `pnpm db:migrate` - Run Drizzle migrations
- `pnpm db:push` - Push schema changes to database
- `pnpm db:studio` - Open Drizzle Studio
- `pnpm db:sync-from-prod` - Rebuild local Postgres from production (see `docs/local-database.md`)
- `pnpm high-schools --list <file.csv>` - Add US high schools from a collected CSV to `high_schools`; `--private <file.csv>` adds them from the federal directory (NCES) instead. A dry run unless `--apply`; `packages/db/cli/high-schools.mts` says where the file comes from. Editors can import the collected CSV at `/portal/high-schools/import` in admin

**Packages**:

- `packages/ui` - Run `pnpm test` or `pnpm test:watch` for component tests
- `packages/clients` - Run `pnpm test` or `pnpm test:watch` for API client tests
- `packages/db` - `pnpm test:integration` runs real-Postgres tests (locking, upserts, transactions) against a throwaway `redshirt_it` database on the local Supabase stack; it refuses any non-local host or other database name

### Running Individual Tests

To run a specific test file:

```bash
cd apps/web
pnpm vitest run path/to/test.test.ts
```

To run tests in a specific package:

```bash
pnpm --filter @redshirt-sports/ui test
pnpm --filter @redshirt-sports/clients test
```

## Architecture

### Monorepo Structure

This is a Turborepo monorepo with four applications and shared packages:

**Applications** (`apps/`):

- `web` - Main public-facing Next.js website
- `admin` - Internal admin dashboard (Next.js)
- `studio` - Sanity Studio CMS
- `functions` - Sanity Functions (deployed from the root `sanity.blueprint.ts`)

**Packages** (`packages/`):

- `ui` - Shared UI components (ui-sdk behaviors styled with Tailwind) and the global stylesheet
- `db` - Drizzle ORM schema, client, and queries for Postgres
- `sanity` - Sanity client, queries, and TypeScript types
- `clients` - External API clients (ESPN, etc.)
- `auth` - Clerk authentication components and utilities
- `analytics` - PostHog and Plausible analytics integration
- `observability` - Sentry error monitoring
- `next-config` - Shared Next.js configuration
- `typescript-config` - Shared TypeScript configurations

### Data Layer Architecture

**Sanity CMS** (`packages/sanity`):

- Content data: posts, authors, tags, schools, sports, conferences, divisions
- Schema definitions live in `apps/studio/schemaTypes/`
- Queries centralized in `packages/sanity/src/queries.ts`
- Types auto-generated in `packages/sanity/src/types.ts`
- Used via `packages/sanity/src/client.ts`

**Postgres Database** (`packages/db`):

- Application data: voter ballots, rankings, user preferences, seasons
- Schema defined in `packages/db/src/schema.ts` using Drizzle ORM
- Database client in `packages/db/src/client.ts`
- Shared queries in `packages/db/src/queries/`
- Drizzle Kit config at `packages/db/drizzle.config.ts`

**Important**: There are two separate data stores:

- Sanity = content (posts, authors, editorial content)
- Postgres = application data (ballots, votes, rankings)

Some entities exist in both systems (e.g., sports, schools) where Sanity is the source of truth for editorial content and Postgres stores the IDs for relational app data.

### Web App Structure (`apps/web`)

**App Router Layout** (`app/`):

- Uses Next.js 16 App Router with route groups
- `(auth)/` - Authentication-related pages (sign-in, sign-up, onboarding)
- `college/[sport]/` - Sport-specific pages (news, rankings, teams)
- `authors/[slug]/` - Author profile pages
- `api/` - API routes (webhooks, cron jobs, RSS feeds)

**Key Directories**:

- `features/<feature>/` - One folder per product area (articles, rankings, voting, ratings, bowls, brackets, portal, teams, people, search, home, about, contact, legal, onboarding). Each holds its `components/`, its reads in `*-queries.ts` (starting with `import "server-only"`), its server actions in `*-actions.ts` (`"use server"`), and its plain helpers
- `components/` - Shared chrome and building blocks used across features (navbar, footer, ads, JSON-LD, Sanity image, rich text)
- `lib/` - Shared helpers: Sanity fetch and draft-mode wrappers, SEO, RSS, base URL
- `server/`, `utils/` - Rate limiting and Redis
- `types/` - TypeScript type definitions
- `hooks/` - React hooks

Pages compose and never fetch. A page renders static chrome and `<Suspense>`, resolves its `params` with `params.then(...)` (or `draftAwareParamsPage` for Sanity content, which keeps published pages in the static shell), and hands plain values (`slug`, `sport`, `perspective`) to an async feature component that does the reads. Page tests render that component with `renderable` from `__tests__/helpers/server-component.ts`.

**Environment Variables**:

- Managed with `@t3-oss/env-nextjs` in `app/env.ts`
- Validates environment variables at build time
- Copy `apps/web/.env.example` to `apps/web/.env.local` for development

### Admin App Structure (`apps/admin`)

Internal dashboard for managing ballots and development tools. Shares UI components from `packages/ui` and uses the same authentication system (Clerk) as the web app.

### Styling

- **Tailwind CSS v4** - All apps use Tailwind for styling
- **ui-sdk** (`@ui-sdk/react`) - Unstyled behaviors (focus, keyboard, ARIA, popups) under the components in `packages/ui`. Before changing a component, read `node_modules/@ui-sdk/react/docs/llms.txt` (resolve it from `packages/ui`) and the page for that component
- Design tokens live once, in `packages/ui/src/styles/globals.css`, written with `light-dark()`. It opens with `@layer ui-sdk;` so app styles win over ui-sdk's behavior CSS. `apps/web/app/styles/redshirt.css` and `apps/admin/app/admin.css` import it and add only app-specific fonts, type scale and utilities

### Accessibility

Everything we ship must work with a screen reader, a keyboard alone, 200% zoom, and both themes. The bar is WCAG 2.2 AA, and a change that misses it isn't done.

- **Lint**: every recommended Biome `a11y` rule is on. Fix what it flags; never turn a rule off in `biome.json`. A `biome-ignore` needs a reason that says why the code is accessible anyway
- **Component tests**: for a new page or interactive component, assert `expect(await accessibilityIssues(document.body)).toEqual([])` (`apps/web/__tests__/helpers/axe.ts`). These run in CI
- **Browser checks**: `pnpm test:a11y` in `apps/web` runs axe over every kind of page in light and dark (`BASE_URL=http://localhost:3000` points it at a running server). It isn't in CI, so run it after UI changes, and add each new route to `apps/web/e2e/accessibility.spec.ts`
- Axe can't judge meaning, so read new UI in the accessibility tree too. What it won't catch, and we've had to fix:
  - An `aria-label` replaces the element's text. Include what's shown (`School: Montana`, not `School`), or drop the label and add `sr-only` text
  - `aria-label` does nothing on a plain `div` or `span`. Use `sr-only` text, with the visual shorthand `aria-hidden`
  - Spell out symbols and codes: "Montana to Idaho" for an arrow, "Redshirt Junior" for `R-Jr`
  - Put content with nothing focusable in it in `ScrollRegion` (`packages/ui`) if it scrolls, so a keyboard can scroll it
  - Links inside a sentence are underlined; color alone isn't enough
  - Don't set `list-none` on a list: VoiceOver stops announcing it. The base styles already hide markers safely

### Testing

**Vitest** is configured across multiple workspaces:

- Web app: `apps/web/vitest.config.ts` (happy-dom environment)
- Admin app: `apps/admin/vitest.config.ts`
- UI package: `packages/ui/vitest.config.ts`
- Clients package: `packages/clients/vitest.config.ts`

Test files use the pattern `*.test.ts` or `*.test.tsx` and are typically located in `__tests__/` directories or co-located with the source files.

## Key Patterns

### External API Clients

ESPN and other external API clients are defined in `packages/clients/` with:

- Type definitions using Zod schemas
- API functions with proper error handling
- Tests with fixtures in `__tests__/` directories

### Database Queries

- Centralize reusable queries in `packages/db/src/queries/`
- Use Drizzle ORM for type-safe database operations
- Run migrations with `pnpm db:migrate` before pushing schema changes

### Sanity Content

- Editorial house rules (headline, summary, body, image, byline limits and wording) live in `apps/studio/house-rules/` as plain functions with tests. Schema validation, the Story Check pane, and migrations all call them, so change a rule there, not in a schema file
- An article's division is a `classification` document (NCAA Division I; Studio labels it "Division"), plus an optional `sportSubgrouping` ("Subdivision": FBS, Mid-Major). Queries expose it under the key `division`, which routes and Postgres use. There is no `division` document type
- Article formats (`storyType`: news, analysis, feature, opinion, game preview, game recap) live in `packages/sanity/src/story-types.ts`, shared by Studio and site. Beats and series (Recruiting, Transfer Portal, NIL, Bowl Projections) are tags with a `kind`, not formats
- Players, rosters, recruiting data, and games never live in Sanity. Articles reference them as `"<provider>:<id>|<label>"` strings (`gameRef`, and `playerRef.ref`; see `packages/sanity/src/external-refs.ts`). A `playerRef` also stores `key` (`"redshirt:412"`, no label), which queries match exactly with `array::intersects(players[].key, $keys)`. Never filter with `count(arr[...]) > 0` or a prefix test on array items: both scan every post `apps/studio/schemaTypes/__tests__/no-player-data.test.ts` fails if a player or game document type appears
- Article and legal bodies have one link annotation, `link` (`linkType`: internal reference, site path, or external URL). Older link formats are legacy and converted by migration
- A school's subdivision for a sport is its `conferenceAffiliations[].subgroupingOverride` when set, otherwise its conference's `sportSubdivisionAffiliations` entry for that sport
- Content migrations: see `apps/studio/migrations/README.md` for how filters behave and the run order
- All Sanity queries should use GROQ queries defined in `packages/sanity/src/queries.ts`
- Never follow a reference (`->`) inside a query filter: it runs once per candidate document and grows with every article published. Compare `_ref` against ids from a subquery that doesn't depend on the document (see `sportIdBySlug` in `queries.ts`). `->` in projections is fine
- Use the typed Sanity client from `packages/sanity/src/client.ts`
- Types are auto-generated. Run `pnpm type` in `apps/studio` after any schema change and after adding, changing, or deleting a query in `packages/sanity/src/queries.ts`, then run `pnpm biome format --write packages/sanity/src/types.ts` from the repo root (typegen output fails lint until formatted) and commit the regenerated file with the change. Deleting a query also deletes its `…Result` type, so fix or remove any code that imports it

### Shared Components

- Add reusable UI components to `packages/ui/src/components/`
- Export components in package.json exports map
- Wrap a ui-sdk part to give it classes; re-export parts that need none (see `packages/ui/src/components/select.tsx`). Style state with ui-sdk's attributes (`data-open`, `data-selected`, `data-starting-style`, `data-ending-style`), never Radix's `data-[state=...]`
- Swap a part's element with `render` (`<Button render={<Link href="/" />}>`); there is no `asChild`
- Select and Tabs report `null` when nothing is selected; wrap a handler that expects a string in `whenSelected` from `@redshirt-sports/ui/lib/utils`

### Package Dependencies

When one workspace needs another, reference it in package.json:

```json
"dependencies": {
  "@redshirt-sports/ui": "workspace:*"
}
```

## Important Notes

- **Node Version**: Requires Node.js 22.12 or higher (see `package.json` engines field)
- **Package Manager**: Uses pnpm 10+ (see `packageManager` field)
- **Git Workflow**: Main branch is `main` - create feature branches for new work
- **License**: AGPL-3.0 - modifications must be made available under the same license
