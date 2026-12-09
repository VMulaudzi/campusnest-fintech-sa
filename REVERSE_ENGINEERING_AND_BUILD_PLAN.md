# Grow-Link Reverse-Engineering and Build Plan

> **Superseded on 2026-12-05:** this document was written for an AWS
> RDS/Drizzle/Clerk migration. Supabase is now the selected backend. Do not
> execute the RDS, Drizzle runtime, Clerk, Cognito, or S3 cutover steps below.
> The current provider setup and migration workflow are in
> [PROVIDER_CONNECTIONS.md](PROVIDER_CONNECTIONS.md); the remainder of this
> file is retained as historical discovery notes.

## Purpose

Document the original platform migration proposal and its discovery work.
The active target is Supabase while preserving product behavior, financial
correctness, privacy, and access controls.

This is a migration plan, not approval to remove dependencies immediately. The
current application remains the behavior and security baseline until each
replacement has passed its acceptance gates.

## Product and codebase baseline

The original product guide, `growlink specs page.docx`, describes four connected
pillars:

1. **Student Living** — accommodation, applications, leases, accreditation,
   providers, facilities, and maintenance.
2. **Grow-Link Pay** — bursaries, wallets, payments, escrow, disbursements, and
   financial reporting.
3. **Nexus** — opportunities, matching, careers, alumni, mentoring, and gap
   funding.
4. **Thrive** — student wellbeing, case management, and academic support.

It also describes the public website, account security, student portal, staff
and partner admin console, and background integrations and scheduled jobs.
This guide is the product map, not a complete technical inventory. The current
code and its tests are authoritative for behavior that has since been added.

The initial scan found approximately 725 TypeScript/TSX files and 163,000
source lines, including roughly 229 route files and 220 components. The
application is based on React and TanStack Start. It currently has:

- 329 SQL migrations under `supabase/migrations/` and 67 under
  `drizzle/migrations/`; their relationship and current schema state must be
  established before database cutover.
- Supabase usage across hundreds of source files. Supabase currently supplies
  authentication, database APIs, row-level security (RLS), storage, and
  database functions/triggers.
- Lovable build configuration and runtime integrations for AI, email/SMS,
  maps, Paddle proxying, MCP, OAuth, and development tooling.
- The original global stylesheet was `src/styles.css`; the initial structure
  work moves it into `src/styles/global.css`, plus many substantial route files.
- Important behavioral/security tests, including payment, housing, privacy,
  accreditation, maintenance, and role-scoping suites.

## Historical target direction (superseded)

| Concern | Target |
| --- | --- |
| Database | PostgreSQL on AWS RDS |
| Database access and migrations | Drizzle ORM / Drizzle Kit |
| Authentication | Clerk |
| Private/public file storage | Amazon S3 |
| Transactional email | Amazon SES |
| AI | Amazon Bedrock; no OpenAI dependency |
| Opportunity source | Adzuna API plus approved existing sources |
| SMS / WhatsApp | Twilio directly |
| Application runtime | Node.js hosted on AWS |

### Decisions to confirm before the relevant integrations are migrated

- **AWS application hosting:** use ECS Fargate behind an Application Load
  Balancer as the default proposal; confirm whether the owner prefers another
  AWS Node host.
- **Adzuna API:** include it in the Nexus opportunity-source inventory. The
  initial source scan found no Adzuna references in the current code, so
  confirm the intended API product, account/plan, regions, and credentials
  during discovery.
- **Paddle:** the repository already has the Paddle Node SDK, but some flows
  currently go through a Lovable connector gateway. Confirm direct Paddle API
  usage and webhook ownership.
- **Google Maps:** confirm direct Google Maps APIs and the billing/project
  account to use.
- **MCP and OAuth routes:** determine whether these Lovable-generated
  integrations are used by external clients. Replace them with an owned
  implementation or explicitly retire them.
- **Clerk account migration:** decide how existing users, verified emails,
  password credentials, MFA enrollment, invitations, and role assignments
  will be imported or reset. Never copy passwords or MFA secrets into ordinary
  application tables.
- **RDS deployment details:** confirm AWS account/region, production and
  non-production environments, networking, backup retention, and recovery
  objectives before provisioning.

These are decision gates, not reasons to stall codebase discovery or local
development work.

## 25% delivery cadence

Treat each quarter as a gated delivery increment, not a calendar estimate.
Do not claim an increment complete until its exit criteria are verified.

1. **0–25% — Discovery and safe baseline:** map routes, domains, dependencies,
   database/security behavior, integrations, tests, and current performance;
   make the repository safe to work in. Gate: baseline build/tests run and the
   current database/security model is verified or its access blocker is
   explicitly resolved.
2. **25–50% — Owned platform foundation:** establish the non-Lovable Node
   build, Clerk boundary, Drizzle/PostgreSQL test setup, AWS service adapters,
   and contributor guide. Gate: a protected end-to-end vertical-slice proof
   passes against the target platform.
3. **50–75% — Product and data migration:** migrate data and product workflows
   in tested vertical slices, with payment and other high-risk behavior held
   behind reconciliation and security gates.
4. **75–100% — Cutover and legacy removal:** rehearse and execute production
   cutover, verify recovery and observability, and remove Supabase/Lovable
   dependencies only after every consumer has moved.

## Target code organization

Preserve TanStack Start and its file-based routing initially; changing the
framework at the same time as the backend would add unnecessary migration
risk. Adopt the requested organization incrementally and verify the exact
TanStack route-directory configuration before moving generated routes.

Proposed shape:

```text
src/
  pages/                  # File-based route modules; route-specific UI/data wiring
    api/                  # HTTP endpoints and webhooks, kept server-only as needed
  components/
    shared/                # Reusable product UI shared across pillars
    student-living/        # Reusable Student Living UI
    pay/                   # Reusable Grow-Link Pay UI
    nexus/                 # Reusable Nexus UI
    thrive/                # Reusable Thrive UI
    ui/                    # Small, app-wide design-system primitives
  styles/
    tokens.css             # Design tokens and theme variables
    global.css             # Global resets and app-wide styles
    ...                    # Shared/domain styles, grouped by feature
  server/                 # Server-only code; never imported into browser bundles
    auth/                  # Clerk verification, session and authorization helpers
    db/                    # Drizzle connection, schema access and transactions
    storage/               # S3 upload, download and access-control helpers
    email/                 # SES delivery
    messaging/             # Twilio delivery and callbacks
    ai/                    # Bedrock clients and server-side AI workflows
    job-sources/           # Adzuna and other approved opportunity providers
    jobs/                  # Scheduled and asynchronous work
    integrations/          # Paddle, Maps, and other confirmed external services
  lib/                     # Shared, environment-neutral rules and utilities only
```

Rules for the refactor:

- Keep a page's small, one-use buttons and helpers in that page file. Extract
  only when code is reused or the page becomes meaningfully easier to
  understand.
- Route files should primarily connect URL params, loaders/actions, and page
  UI. Put genuinely reusable panels in the matching pillar folder; use
  `components/shared` only when multiple pillars use them. Keep one-use
  controls local rather than creating a file for every button.
- Keep design tokens in one place. Group shared and pillar styles under
  `src/styles/` in small batches while preserving the current design and
  rendered behavior. Do not create a separate stylesheet for every trivial
  component or duplicate rules across pages.
- Keep server credentials and server SDK clients inside `src/server/`.
  Browser code must never import a service-role key, Clerk secret, database
  connection, S3 secret, SES credential, Bedrock, Adzuna, or Twilio secret.
- Keep TanStack-generated route files generated. Update the plugin's route
  configuration, move routes in bounded batches, and regenerate
  `routeTree.gen.ts` rather than hand-editing it.
- Use domain terminology from the four pillars to group server modules and
  tests where that improves navigation, without forcing a large rewrite of
  stable code.
- Add a short contributor guide with the folder map, naming/import rules,
  route and server-module examples, and the exact local validation commands.
  Keep the structure shallow and consistent; prefer an obvious file over a
  new abstraction or barrel-export layer.

### Readability, security, and performance standards

- **Easy to locate:** a developer should be able to start from a URL in
  `src/pages/`, follow its imported UI in `src/components/`, find its styling
  in `src/styles/`, and find trusted server work in `src/server/`. Keep these
  boundaries consistent across all four pillars.
- **Safe by default:** all database writes, role/scope checks, provider secrets,
  signed file access, and privileged integrations stay on the server. Validate
  untrusted input at the boundary, enforce authorization in the server
  operation, and fail closed.
- **Fewer unnecessary hops:** call AWS and approved providers from owned
  server adapters, not through Lovable gateways. Set explicit timeouts,
  bounded retries, quotas/rate limits, and observable failure behavior.
- **Protect private data:** never put student, health, identity, financial, or
  private residence data in a shared cache. Cache only data whose visibility
  and freshness rules are understood.
- **Measure before optimizing:** record representative route bundle sizes,
  database query plans/latency, server response latency, and provider usage
  before migration. Set and test practical budgets from that baseline rather
  than guessing thresholds.
- **Keep database work deliberate:** use scoped queries, select only needed
  fields, paginate large lists, prevent N+1 patterns, and add indexes only
  where query plans and workload justify them.

## Execution phases

### Phase 0 — Establish a safe baseline and complete the inventory

**Work**

- Confirm the working tree and protect existing local changes. Keep local
  environment files and credentials out of commits, reports, and generated
  documentation.
- Establish baseline performance measurements for representative public,
  student, admin, and high-volume data routes, plus expensive AI and scraper
  tasks.
- Record the current install, build, lint, unit-test, and available browser /
  database test results. Identify tests that cannot currently run because
  credentials or external services are unavailable.
- Build a product-to-code index from the original guide and current route tree:
  page, role, data entities, server functions, external services, and guarding
  tests.
- Inventory all database tables, views, RPCs, triggers, policies, grants,
  storage buckets, edge/server functions, and scheduled jobs. Distinguish
  current schema from historical migration steps.
- Inventory every Lovable dependency and endpoint and identify its owning
  feature and current fallback/error behavior.
- Establish the list of production-critical flows, with special treatment for
  payouts, escrow, student privacy, accreditation, photo evidence, and
  emergency alerts.

**Exit criteria**

- A route/domain/service inventory exists and maps the original four pillars
  to the current implementation.
- There is one verified description of the current production schema and of
  which migration history produced it.
- Every high-risk authorization rule has an identified test or a recorded test
  gap with an owner and remediation step.
- Baseline validation results and environmental limitations are recorded.

### Phase 1 — Define and prove the target platform foundation

**Work**

- Create an owned Vite/TanStack Start configuration, removing reliance on the
  Lovable Vite wrapper only after reproducing required React, Tailwind,
  TypeScript path alias, TanStack, Nitro/Node, and error-reporting behavior.
- Select the AWS Node hosting target and establish local development parity.
- Add environment validation, secrets management conventions, structured
  logging, request IDs, health checks, and safe error reporting.
- Establish Clerk server-side token verification and a shared authorization
  interface. Do not scatter Clerk-specific permission checks throughout page
  components.
- Establish a single Drizzle/PostgreSQL migration workflow and test database.
  The current `drizzle/schema.ts` is intentionally blank and
  `drizzle.config.ts` reads `LOVABLE_DB_MIGRATION_URL`; build a real owned
  schema/config rather than assuming Drizzle is already the active app layer.
- Define the private-by-default S3 access model, upload size/type checks, and
  signed URL behavior before moving real files.
- Build provider adapters for SES, Twilio, Bedrock, Adzuna, and each confirmed
  integration; make provider errors explicit and observable.
- Add a Bedrock proof of capability for the actual AI workloads (chat,
  opportunity scraping/enrichment, CV/application assistance, and insights),
  including structured-output quality, streaming/voice latency where required,
  cost controls, and supported language requirements. Do not select a model
  based on a simple API smoke test.
- Inventory job-listing sources and add Adzuna API configuration, quotas,
  attribution, and data-retention requirements to the Nexus source design.

**Exit criteria**

- A clean environment can install, type-check, build, and run the app without
  the Lovable Vite package.
- Server-only secrets are unavailable to client bundles.
- Clerk authentication works in local and deployed-like environments; invalid
  or missing tokens fail closed.
- The app can connect to a disposable PostgreSQL database using Drizzle and
  apply a clean migration set.
- Provider adapters have focused tests with network calls mocked; no production
  credentials are needed to run the test suite.

### Phase 2 — Reconcile and migrate the database

**Work**

- Determine the exact current Supabase schema from migrations and a
  representative database snapshot, not by mechanically concatenating SQL.
- `drizzle/schema.ts` is currently intentionally blank. Reconstruct the
  production schema from verified Supabase migration state and an approved
  schema-only snapshot, then compare it with all historical Drizzle
  migrations. Identify duplicate, divergent, missing, obsolete, and
  data-dependent objects.
- Convert current schema, indexes, constraints, enums, triggers, and functions
  into a maintainable PostgreSQL/Drizzle-owned migration history.
- Document every Supabase RLS policy, grant, and privileged function as an
  explicit authorization requirement. Decide which protections remain
  PostgreSQL constraints/RLS and which are enforced in trusted server
  transactions.
- Build an idempotent, auditable data migration with stable ID mapping,
  validation counts, retry/resume behavior, and a rollback/restore strategy.
- Verify large or sensitive datasets and database functions with domain
  owners, especially payment ledgers, escrow, accreditation evidence,
  student identity, and audit history.

**Exit criteria**

- A new RDS-compatible PostgreSQL database can be created from the owned
  migration history with all required constraints and indexes.
- Every current Supabase table and critical database behavior is mapped to a
  target object or documented retirement decision.
- Data migration reconciles row counts and domain totals; financial balances
  and payout states match exactly.
- No production cutover depends on running both Supabase and Drizzle migration
  histories against the same database.

### Phase 3 — Replace authentication and authorization

**Work**

- Migrate sign-up/sign-in, Google sign-in, password reset/change, verification,
  MFA, invitations, account linking, and role provisioning to Clerk.
- Map Clerk identities to internal application users with stable IDs and
  verified identity rules.
- Port role and scope checks into reusable server authorization helpers and
  scoped database queries/transactions.
- Preserve owner-only student data, institution/department scope, residence
  ownership, provider/building scope, employer application visibility, and
  staff role boundaries.
- Rewrite Supabase RLS tests as direct PostgreSQL-backed integration tests for
  the new auth and authorization model. Include attempts to bypass the UI and
  call endpoints directly.

**Exit criteria**

- All role and ownership rules have automated negative and positive tests.
- Server mutations reject unauthorized callers even when invoked directly.
- Student, alumni, employer, university, provider, finance, and admin access
  match the established behavior.
- Account migration/reset behavior is tested, communicated, and approved.

### Phase 4 — Replace files and external service integrations

**Work**

- Move file upload/download paths to S3 with private buckets by default,
  least-privilege IAM, scoped keys, signed URLs, and safe content validation.
- Preserve photo capture registration, photo stamping, GPS evidence,
  accreditation document relationships, private finance invoices, and
  residence photo visibility.
- Replace email gateway use with SES; preserve templates, branding, delivery
  status callbacks, retries, and notification preferences.
- Replace SMS/WhatsApp gateway use with direct Twilio APIs; preserve inbound
  persistence-before-reply, human handoff, webhook signature checks, and
  delivery callbacks.
- Replace Lovable AI calls with Amazon Bedrock for chatbot/coach, opportunity
  scraping and enrichment, CV/application assistance, and insight workflows.
  Preserve task behavior, structured output validation, rate limits, privacy
  boundaries, and explicit provider failure handling. Do not add an OpenAI
  dependency.
- Integrate Adzuna through a dedicated server-side job-source adapter. Keep
  API credentials server-only; implement request quotas, pagination,
  deduplication, source attribution, freshness/expiry rules, and the listing's
  own application URL. Use Bedrock only where AI enrichment is needed; it does
  not replace the source API or Adzuna's attribution and usage requirements.
- Migrate Paddle to the agreed direct integration and preserve signature
  verification, idempotency, subscription/refund handling, and financial
  audit trails.
- Migrate Maps to the agreed project/API with key restrictions and server-side
  geocoding where appropriate.
- Replace or explicitly retire MCP and Lovable OAuth integration routes.

**Exit criteria**

- Every storage object has a documented owner, access rule, migration mapping,
  and verified download/upload path.
- Provider webhooks verify signatures, are idempotent, and have replay tests.
- Notifications, Bedrock AI, and Adzuna ingestion work without Lovable
  credentials and fail visibly on provider errors or quota exhaustion.
- Photo, payment, webhook, and messaging security regression tests pass.

### Phase 5 — Reshape the code in bounded, behavior-preserving slices

**Work**

- Configure TanStack routes under `src/pages/` and move routes in small,
  reviewable batches, regenerating the route tree after each batch.
- Move server-only implementations from the mixed `src/lib` area into
  `src/server/`; keep shared pure business rules in `src/lib` or domain
  modules.
- Move global and reusable CSS into `src/styles/` and keep tokens centralized.
- Reduce large page files only when extraction improves ownership and
  readability; leave small one-off controls in the page.
- Keep route URLs, loaders, forms, redirects, authorization behavior, loading
  states, and accessibility intact.

**Exit criteria**

- Every route resolves to the same URL and behavior as before.
- No server-only module leaks into client output.
- A new developer can use the contributor guide to locate a page, its shared
  UI, styles, server operation, and focused tests without relying on tribal
  knowledge.
- Representative route and server performance is measured against the Phase 0
  baseline; avoid regressions caused by duplicated queries, oversized client
  bundles, or unnecessary service hops.
- Formatting, lint, type-check, production build, unit tests, and route-focused
  browser tests pass after each batch.
- The new folder layout is documented and consistently followed by new code.

### Phase 6 — Migrate product behavior by vertical slice

Each slice includes its UI, database schema/query, authorization, external
services, tests, and operational observability. Do not migrate all UI first
and leave the backend for later.

Suggested order:

1. Public pages and public opportunity browsing.
2. Identity, profile, preferences, and portal shell.
3. Nexus opportunities, student matching, applications, alumni, and employer
   visibility.
4. Student Living applications, residences, allocations, leases, and
   provider access.
5. Maintenance, campus repairs, photos, notifications, and provider workflows.
6. Accreditation, checklist evidence, scoring, decisions, reports, and GPS/photo
   requirements.
7. Thrive check-ins, advisors, risk alerts, and escalation workflows.
8. Grow-Link Pay, bursaries, wallets, escrow, reconciliation, payouts, and
   financial reporting.
9. Admin, audit, scheduled jobs, bulk import/export, and remaining reports.

Pay is intentionally late because it has the highest financial and
reconciliation risk. Emergency alerts and mandatory accreditation controls
must preserve their existing fail-closed database/server protections and must
not be weakened to simplify migration.

**Exit criteria for each slice**

- The feature works end-to-end against the target database and target providers.
- Role-scoped read and write tests pass, including unauthorized direct requests.
- Existing high-risk behavior has a matching regression test.
- User-facing errors and operational failures are visible and actionable.
- The slice can be enabled or rolled back without corrupting data or losing
  auditability.

### Phase 7 — Cutover, observe, and decommission

**Work**

- Rehearse data migration, verification, DNS/traffic cutover, rollback, and
  recovery from backups in a production-like environment.
- Prefer read-only parity checks and sampled reconciliation before cutover.
  Avoid uncontrolled dual writes, especially for payments and notifications.
- Freeze or carefully gate writes during final migration; record counts,
  financial totals, storage object counts, and identity mappings.
- Monitor authentication, authorization denials, database errors, webhook
  retries, queue/job failures, email/SMS delivery, payment reconciliation, and
  storage access.
- Retire Supabase and Lovable credentials only after all traffic, scheduled
  tasks, webhooks, tests, and operational jobs have moved.
- Remove obsolete packages, integrations, generated routes, configs, old
  environment variables, and migration history only after verifying no
  remaining consumer. Remove OpenAI-specific packages and credentials once
  searches and builds confirm nothing still depends on them.

**Exit criteria**

- Production smoke tests pass for each pillar and each critical role.
- Database and financial reconciliation meet agreed tolerances (financial
  ledgers and balances require exact reconciliation).
- Backups and rollback procedures have been exercised.
- No runtime, build, test, workflow, script, or deployment references require
  Supabase or Lovable.
- Credentials that were used by the old platform are revoked/rotated where
  appropriate and stored only in approved secret management.

## Test and release gates

Every phase uses the smallest focused validation first, then the broader
regression suite before release:

1. Formatting/lint, type-check, and unit tests for changed modules.
2. PostgreSQL integration tests for schema, constraints, authorization, and
   transactions.
3. Browser tests for routes, auth redirects, accessibility, and critical user
   flows.
4. Security tests for access control, webhook verification, file access,
   credential isolation, and fail-closed behavior.
5. Full production build and deployment smoke tests.

No phase is complete solely because it compiles. Completion requires the
phase's stated behavior and security gates.

## Key risks and guardrails

- **Authorization regression:** Supabase RLS currently protects many reads and
  writes. Treat every policy and SQL function as a security requirement; never
  replace it with hidden UI controls.
- **Financial inconsistency:** do not dual-write ledgers or payout state
  without a specifically designed reconciliation protocol. Require exact
  financial reconciliation before enabling writes on the target.
- **Data loss or mismatched identities:** preserve stable ID mappings and
  verify ownership, relationships, and counts before cutover.
- **Photo/evidence leakage:** preserve private bucket semantics, GPS/photo
  registration, and the existing stamped-camera-only constraints.
- **Provider failure behavior:** do not return success-shaped results when
  SES, Twilio, Bedrock, Adzuna, Paddle, Maps, or jobs fail.
- **Scope growth:** preserve current product behavior first; separately approve
  feature changes or retirement of functionality absent from the plain-English
  guide.
- **Maintainability regression:** do not replace the old coupling with a new
  maze of generic service layers, per-control files, duplicate styles, or
  deeply nested folders. Every abstraction must make a real reuse, security,
  or testing boundary clearer.
- **Secrets:** never put `.env` contents in plans, commits, tickets, or chat.
  Rotate credentials if they have been exposed beyond the intended environment.

## Immediate next work

1. ~~Remove the Lovable Vite wrapper and MCP build plugin; verify the direct
   TanStack/React/Tailwind/Nitro Node build.~~ **Complete (2026-11-29).**
2. ~~Record repeatable build, type-check, unit-test, lint, and local route
   baselines.~~ **Complete (2026-11-29).** The lint baseline is not clean and
   must not be treated as an acceptance pass.
3. Confirm the open provider/account/hosting decisions above.
4. Complete Phase 0's route-to-domain, Supabase database/security, and Lovable
   service inventories.
5. Establish repeatable baseline commands and a disposable PostgreSQL test
   environment. **Blocked without PostgreSQL/Docker tooling or approved live
   database credentials.**
6. Implement a small platform proof: Clerk-authenticated request, scoped
   Drizzle query, one protected route, and a PostgreSQL authorization test.
7. Review the proof and schema reconciliation before selecting the first
   production data migration or bulk folder move.
