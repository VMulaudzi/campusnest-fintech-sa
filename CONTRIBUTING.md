# Contributing to Grow-Link

This guide is the quick map for finding and safely changing code. The repository
is being reorganized gradually; use the **current location** column until a
migration is implemented and verified.

## Two apps while we migrate (read this first)

The site is being moved from TanStack Start (`src/routes/`) to Next.js
(`src/app/`). Both run from this repo until every page has moved.

- **Moved pages** live in `src/app/<page>/page.tsx`. Their text and layout are
  next to the page. Pages that moved are listed in the "Next.js / AWS Amplify
  migration" section of `REVERSE_ENGINEERING_INVENTORY.md`.
- **Every moved page still has an old copy** in `src/routes/`. If you change a
  page's text, change both until the old route is deleted. (`/about`,
  `/privacy-policy` and `/terms-of-use` share one content file, so edit it once.)
- **Not moved yet:** anything that signs in, reads the database or uploads files.
  Keep working on those in `src/routes/`.
- Shared Next.js UI goes in `src/components/shared/`. Do not import
  `src/components/*` files that use `@tanstack/react-router` from `src/app/`.
- Commands: `bun run dev:next`, `bun run build:next`, then
  `bun run start:next` and `bun run test:next-public-pages` for the smoke test.
- Do not load real student or financial data into AWS until the POPIA
  cross-border review is recorded in the inventory document.

## Where things live

| What you are changing | Current location | Target direction |
| --- | --- | --- |
| A URL/page | `src/routes/` | `src/pages/` after TanStack route configuration is migrated |
| App-wide styling and design tokens | `src/styles/global.css` | Keep shared styles under `src/styles/` |
| Shared UI primitives | `src/components/ui/` | Keep app-wide primitives here |
| Reusable product UI | `src/components/` | Group shared components by pillar when they are genuinely reused |
| Pure rules and browser-safe helpers | `src/lib/` | Keep environment-neutral code out of server-only modules |
| Server functions and integrations | `src/lib/*.functions.ts`, `src/lib/*.server.ts`, `src/integrations/`; initial AI, Living, and Nexus modules in `src/server/` | Move trusted code into `src/server/` by capability |
| Supabase-generated database types | `src/integrations/supabase/types.ts` | Generated reference only; do not hand-edit |
| Database history | `supabase/migrations/` | Add all schema changes as Supabase SQL migrations; `drizzle/migrations/` is a frozen source archive |
| Tests | `tests/`, `src/**/*.test.*` | Add focused regression tests alongside the existing test conventions |

`src/server/` and `src/pages/` are target locations, not yet the current
application structure beyond the initial application-AI module in
`src/server/ai/`, residence map module in `src/server/living/`, and Nexus
modules in `src/server/nexus/`. Do not move route modules or additional
server functions there until the relevant route/build configuration and
imports are migrated together.

## Page and component conventions

- Start with the matching file in `src/routes/`; TanStack file routes determine
  URLs, loaders, actions, and route nesting.
- Keep a one-use button or small helper in its page. Extract a component when
  it is reused or when doing so makes a substantial page easier to understand.
- Put shared design-system primitives in `src/components/ui/`. Do not create a
  new file for every small control.
- Keep product rules in shared rule modules rather than reimplementing them
  differently in individual screens.
- Keep styling in `src/styles/`; add a global token once and reuse it.
- Use the existing `@/` import alias and naming patterns.
- Never edit `src/routeTree.gen.ts` by hand. Change route configuration or route
  files and let the TanStack tooling regenerate it.

## Server and security boundaries

- The current suffixes `*.server.ts` and `*.functions.ts` identify code that
  may execute on the server. Check imports before moving or reusing it.
- Do not import server-only modules or credentials into browser code.
- Enforce authentication, role, ownership, and institution/building scope in
  trusted server/database operations. Hiding a page or button is not
  authorization.
- Preserve database constraints, triggers, and RLS behavior in Supabase. In
  particular, do not bypass the established payment release,
  student privacy, accreditation evidence, emergency alert, or photo-capture
  controls.
- Do not read, paste, log, or commit `.env` values. `.env` and `.env.*` are
  ignored; `.env.example` may contain names and safe placeholders only.
- Run database and end-to-end tests only against disposable or explicitly
  approved test services. Never point fixtures or cleanup code at production.
- Use [PROVIDER_CONNECTIONS.md](PROVIDER_CONNECTIONS.md) for Supabase Auth,
  database, Storage, SQL migrations, and the remaining external providers.

## Common commands

This project uses Bun and the committed `bun.lock`:

```powershell
bun install --frozen-lockfile
bun run lint
bun run test:unit
bun run build
```

Database-backed access-control tests need a dedicated test configuration and
services. Follow `tests/README.md`; never substitute production credentials.
Some browser suites also need the app running.

## Supabase database workflow

Supabase is the application database, authentication, and file-storage
provider. Use the Supabase CLI and `supabase/migrations/` for database work.
The historical `drizzle/migrations/` files have been restored into the
Supabase migration chain and remain only for audit/reference; do not apply
them separately. Check the linked project's migration history and review a
dry run before pushing. Run database-backed tests only against a disposable
test project.
