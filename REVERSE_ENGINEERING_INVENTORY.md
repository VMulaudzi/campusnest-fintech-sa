# Reverse-Engineering Inventory — Increment 1

> **Current direction (2026-12-05):** Supabase is the selected database,
> authentication, and storage provider. The RDS/Drizzle/Clerk/Cognito/S3
> migration notes below are historical and are not the active plan. The
> database migrations formerly held under `drizzle/migrations/` have been
> restored into `supabase/migrations/`; the original Drizzle files remain as a
> frozen archive. Earlier sections titled "No-Supabase target decision" and
> "Next.js / AWS Amplify migration" are superseded; see
> [PROVIDER_CONNECTIONS.md](PROVIDER_CONNECTIONS.md) for current setup and
> migration safety steps. The local migration reset and database-backed RLS
> suite have now passed; remote migration history and deployment remain gated
> on a verified non-production project and backup.

## Progress report — 2026-12-06

### Completed in the repository

- Supabase is restored as the only application database, authentication, and
  file-storage provider. The unused RDS/Drizzle runtime, Clerk/Cognito token
  verifiers, and S3 helper have been removed.
- All 67 archived database migrations were copied byte-for-byte, in source
  order, into `supabase/migrations/`; the active chain now contains 399 SQL
  migrations. The old `drizzle/migrations/` files remain as a read-only archive.
- `.env.example`, provider setup, local CLI scripts, health reporting, and
  contributor guidance now describe the Supabase configuration.
- Local code checks pass: 285 unit tests, production build, TypeScript check,
  targeted lint of changed platform files, migration-copy verification, and
  `git diff --check`. Nexus source and tests now pass targeted lint, and its
  focused unit tests pass 28/28. Student Living domain helpers, unit tests, and
  the accreditation checklist manager pass targeted lint; its focused unit
  tests pass 126/126. After formatting the Student Living surface, its broader
  lint sweep now has 0 errors and 11 Fast Refresh warnings (down from 4,659
  findings). The full unit suite passes 285/285, TypeScript and the production
  build pass, and the full repository lint run remains incomplete.

### Other pillars: Pay, Thrive, and shared alerts

- Thrive's admin and student alert queries now use generated Supabase types,
  reject unknown alert statuses at the database boundary, and have a unit
  regression test. The scoped Thrive lint sweep passes with 0 errors and 8
  Fast Refresh warnings.
- Pay server functions now pass the authenticated session context directly;
  payout paths use typed session context and guard missing escrow-account IDs
  before ledger writes. Funding, wallet, batch, upload, escrow, overview,
  catalogue, reconciliation, approval, bank-account, and staff-payment paths
  now use generated Supabase types rather than broad `any` casts. The student
  Pay portal and payment-schedule manager also use inferred query row types,
  validated category selections, and `unknown` mutation errors. Merchant bulk
  upload now uses typed lookups and authenticated context, validates merchant
  enum values with type guards, and reports lookup query failures.
- Latest local release checks (2026-12-06): 285/285 unit tests, TypeScript,
  production build, Pay-scoped lint, and `git diff --check` pass. The built
  server smoke test returned HTTP 200 for `/` and `/api/health`; the health
  endpoint confirms configuration presence, not live Supabase connectivity.
  Build output includes non-blocking TanStack `inputValidator()` deprecation
  and oversized-chunk advisories.
- The filename-scoped Pay sweep covers 105 TypeScript files under `src/`
  (basenames containing `pay`, `escrow`, `payout`, `funding`, `funded`,
  `growlink`, or `disbursement`) now reports 0 lint errors and 0 warnings.
  This filter is narrower than the earlier 114-file/412-error measurement,
  so those counts are not directly comparable. The repository-wide lint
  command did not complete after more than six minutes and produced no result;
  its baseline remains unverified.

### Security review remediation (2026-12-06)

- Payment PINs now use PBKDF2-SHA256 with a legacy SHA-256 upgrade path; OTP
  values are HMACed and stored in a server-only table. A service-role-only
  database function rate-limits OTP issuance and approval attempts.
- Staff can no longer mark bank accounts verified. The database and payout
  blocker require verification reference, timestamp, and actor evidence;
  without an AVS/KYC provider integration the account remains pending and
  landlord payout is intentionally blocked.
- Production responses now include CSP, HSTS, and other security headers.
  CSP retains `unsafe-inline` for current SSR/hydration compatibility and has
  not yet had browser-route compatibility testing.
- Validation after these changes: 290/290 unit tests, TypeScript, focused
  security lint, and production build pass; preview smoke checks returned
  HTTP 200 for `/` and `/api/health`, with CSP and `X-Frame-Options: DENY`.
- Remaining security gates: Supabase Auth CAPTCHA tokens are not wired into
  the signup/sign-in/reset flows; choose and configure a CAPTCHA provider
  before enabling it in Supabase Auth. Bank AVS/KYC integration, local reset
  of migration `0070`, and database-backed Pay E2E tests are also pending.
  In this session `supabase status` could not inspect local containers because
  Docker/Podman was unavailable; no remote project was migrated or written.

### Current database progress

| Gate | Status | What is needed |
| --- | --- | --- |
| Local tooling | Complete | Supabase CLI 3.5.0 is installed as a project dev dependency; Docker Desktop and WSL 3.0.5 are installed, and the Docker engine is running. |
| Full local stack | Partial | Docker image pulls for Studio, postgres-meta, and edge-runtime time out; the core Supabase services run with those optional services excluded. |
| Apply all migrations locally | Complete | `bunx supabase db reset --local` applies the full local migration chain, including the `pg_cron` prerequisite. |
| Verify RLS and database behavior | Complete | `bun run test:rls` passes all 28 suites against the loopback local Supabase stack. |
| Reconcile the connected project | Blocked | The user says the intended Supabase target is production, has not provided a project ref, and has not configured the new project's local environment. Create a separate non-production project first; do not link tests to production. |
| Deploy database changes | Not run | Back up the intended production target, review `supabase db push --dry-run`, resolve any history drift, then push only after explicit target verification. |
| Verify provider-side settings | Not checked | Confirm Auth redirect URLs/SMTP, required Storage buckets and policies, and production secrets in the Supabase/hosting dashboards. |

The current local environment has Supabase URL and publishable-key entries, but
the new project's values are not configured and there is no remote service-role
key or verified remote database session. The local migration reset and all 28
RLS suites have passed against loopback Supabase. The full local stack still
lacks optional Studio, postgres-meta, and edge-runtime services because their
image pulls time out. The user identified the intended remote target as
production but did not provide its project ref; no link, remote migration, or
data-changing test has been run. Never paste a service-role key into chat;
configure it in the ignored local `.env` or the hosting provider's encrypted
secrets. Docker and WSL are only the local runtime for Supabase; application
database, authentication, and storage remain Supabase-only. No separate
PostgreSQL/RDS or Clerk/Cognito application provider has been introduced.

### Same-day finish sequence

1. ~~Provide `pg_cron` to the local Supabase Postgres image without skipping
   scheduled jobs.~~ **Complete:** the full local migration reset succeeds.
2. ~~Run database-backed RLS tests against the local stack.~~ **Complete:**
   `bun run test:rls` passes 28/28 suites.
3. Before any remote validation, provision/use a dedicated non-production
   Supabase project and securely configure its service-role key. Do not run
   destructive RLS tests against production.
4. For production, inspect the linked migration history, take a backup, and
   run `bun run supabase:db:push:dry-run`. If the remote schema already
   contains restored changes, reconcile history or create a reviewed baseline;
   do not blindly replay the 67 migrations.
5. Push only after the backup, migration history, and dry run are understood;
   then verify login, uploads, signed downloads, and key server functions.

Local migration and RLS validation are complete. Remote RLS verification and
deployment remain blocked until a dedicated non-production target and secure
credentials are available, and until the production migration history and
backup are verified.

## Archived discovery notes (2026-12-01)

| Workstream | Status |
| --- | --- |
| Static project footprint and environment-file ignore rules | Complete |
| Route/domain/role/server-operation/test map | Complete (static analysis; loader/action and service-backed test coverage remain limited) |
| Database schema, policies, functions, storage, and migration-state verification | Complete at static level; live schema snapshot remains blocked because no external database service is connected |
| Build, test, and performance baselines | Partial: Bun dependencies, TypeScript and unit tests pass; production build passes with direct TanStack/React/Tailwind/Nitro configuration; lint and live performance baselines remain incomplete |
| Owned adapter migration of Lovable gateway call sites | Complete for non-streaming paths: 29 of 33 files swapped to SES/Twilio/Bedrock/Maps adapters; 4 SSE-streaming AI files remain on the gateway, each marked TODO(bedrock-streaming) |
| Owned Drizzle schema reconstruction | Complete (code-only): drizzle/schema.ts generated from both migration histories by scripts/generate-drizzle-schema.ts (219 tables, 28 enums, 186 parse warnings logged); verification against a live schema remains external |

Percentages will advance only when a workstream's evidence is recorded. The
overall percentage is rounded from completed workstreams out of 16, so it
does not imply that any blocked gate has passed.

Code-only pre-work was completed before installing dependencies or provisioning
services: the global stylesheet now lives in `src/styles/global.css`, and its
route import, Tailwind source path, UI config, and design-token guide were
updated together. `CONTRIBUTING.md` now documents the current layout, safe
change conventions, and target locations for junior developers. The
opportunity-scraping and listing-link server modules have moved from
`src/lib/` to `src/server/nexus/`, with their importers updated. The
application-document AI provider call and reviewer authorization now live in
`src/server/ai/application-ai.server.ts`; the rest of the application-AI
types/helpers remain browser-safe in `src/lib/`. Residence-map data,
geocoding, and location operations now live in `src/server/living/`, with the
server-function wrapper updated. Static reference/path checks, TypeScript
validation, and unit tests pass; the production build and lint remain blocked
or failing as detailed below.

On 2026-11-29 the Lovable Vite wrapper and MCP build plugin were removed from
`vite.config.ts`. The owned configuration now wires TanStack Start, React,
Tailwind, native TypeScript path resolution, the SSR server entry, and a
`node-server` Nitro preset directly. With the same Bun toolchain:
dependencies install frozen, TypeScript passes, 278 unit tests pass, and the
client plus SSR production build passes. Repository-wide lint and live
database/performance verification are still not complete.

The Increment 2 foundation now includes server-only environment validation,
a lazy Drizzle/Postgres connection, a Clerk token-verification boundary,
AWS S3 signed upload/download helpers, SES email, Bedrock conversational AI,
Twilio messaging, Adzuna listing search, and `/api/health`. Unit coverage was
extended to 280 tests. The unused Lovable Vite wrapper package was removed.
These are framework/provider adapters, not proof of a live RDS, Clerk or AWS
deployment. A real migration of the 219-table schema and every Supabase policy,
RPC, trigger, storage object and service integration remains open.

On 2026-12-01 the code-only rebuild was completed. `drizzle/schema.ts` was
reconstructed from both migration histories by
`scripts/generate-drizzle-schema.ts` (219 tables, 28 enums; parse warnings in
`drizzle/schema-generation-report.txt`). 29 of 33 Lovable gateway files were
swapped to the owned adapters: email to SES (`sendEmail` now takes an optional
`from` with `AWS_SES_FROM_EMAIL` fallback and both email functions return
`{ id: string | null }`), SMS/WhatsApp to the direct Twilio client, geocoding
to the direct Google Maps API, and non-streaming AI to Bedrock. The four
remaining files (`building-noi.functions.ts`,
`maintenance-insights.functions.ts`, `residence-insights.functions.ts`,
`live-relay.server.ts`) stream SSE deltas and stay on the gateway, each marked
`TODO(bedrock-streaming)`. After the swap: `bunx tsc --noEmit` clean,
`bun run build` passes (~29 s, nitro node-server preset). The Supabase data
plane (~355 files importing `src/integrations/supabase/*`) is deliberately
unmigrated and is gated on RDS + Clerk credentials per the connection order in
`PROVIDER_CONNECTIONS.md`.

The Drizzle config now accepts owned `DATABASE_URL` first while retaining
`LOVABLE_DB_MIGRATION_URL` as a compatibility fallback. `.env.example` is a
secrets-free environment name inventory for current Supabase/provider variables
and target Clerk/AWS variables; actual `.env*` files remain ignored and were
not read or copied into this inventory.

## Static project map

The current application is a React/TanStack Start application with
approximately 725 TypeScript/TSX files and 163,721 source lines.

| Area | Approximate size / current location |
| --- | --- |
| File-based route modules | 229 under `src/routes/`: 82 root routes, 131 admin routes, 12 API routes, 3 onboarding routes, and 1 well-known route |
| Reusable UI | About 220 files under `src/components/`, including a `ui/` directory |
| Shared and server-oriented logic | About 232 TypeScript/TSX files under `src/lib/`; client-safe and server-specific responsibilities are mixed, with initial AI, Living, and Nexus server-only modules under `src/server/` |
| Styling | Global stylesheet moved to `src/styles/global.css` as the first structure change |
| Database history | 329 Supabase SQL migrations and 67 Drizzle migrations |
| Tests | Browser and integration coverage includes access control, payment, housing, accreditation, student/alumni privacy, and operational workflows |

These are static file counts, not a statement that every file is active or
that all migrations are applied to the current production database.

## Product and ownership map

Use the original `growlink specs page.docx` as the product index and the
existing application/tests as the behavioral source of truth:

- **Student Living:** public housing discovery, applications, accommodation,
  allocation, leases, provider/residence management, maintenance, campus
  repairs, and accreditation.
- **Grow-Link Pay:** student payments, bursaries, wallets, escrow, approvals,
  disbursement, payouts, reconciliation, and financial reporting.
- **Nexus:** opportunities, student matching/applications, career support,
  alumni, mentoring, and gap funding.
- **Thrive:** wellbeing support, advisor workflows, alerts, and reporting.
- **Cross-cutting:** authentication, roles/scopes, public pages, reports,
  notifications, audit history, scheduled jobs, webhooks, and file handling.

The first incremental source map should link each route to its domain, role,
data entities, server operation, external services, and guarding tests. Do not
infer authorization solely from route visibility or page components.

### Route-family map (static, preliminary)

| Product area | Representative route families | Key implementation areas to trace |
| --- | --- | --- |
| Public and identity | Public site, `auth`, `verification`, `change-password`, `start` | `src/start.ts`, `src/lib/session-auth-middleware.ts`, `src/lib/rbac.ts`, Supabase auth integration |
| Student Living | `living.*`, `portal.housing.*`, `portal.maintenance`, `campus-repairs`, `admin/accreditation/*`, `admin/maintenance`, provider dashboard | `src/lib/accommodation-ownership.ts`, accreditation rules, maintenance/campus server functions, photo capture and storage |
| Grow-Link Pay | `portal.pay`, rent flow, admin Grow-Link Pay, escrow, disbursement, payout, reconciliation and payment routes | `src/lib/pay-*.server.ts`, payment authorization functions, database release gates, financial-flow tests |
| Nexus | `opportunities.*`, `portal.nexus.*`, admin Nexus/opportunity routes | `src/lib/nexus*.ts`, scraper functions, opportunity-link/closing-date rules, student/employer privacy tests |
| Thrive | `portal.thrive`, `thrive`, `admin/thrive*` | support-programme, escalation, alert, notification and reporting modules |
| Cross-cutting operations | Admin dashboards, reports, audit, notifications, cron, webhooks, MCP | `src/routes/api/`, `src/lib/*.functions.ts`, `src/lib/*.server.ts`, integrations and scheduled scripts |

This is a navigation map, not a complete or exclusive route classification:
some routes serve more than one pillar. Complete the map by checking route
loaders/actions, authorization, called server functions, and tests for each
route family.

### High-risk behavior and existing regression guards

| Area | Existing regression coverage to preserve and port |
| --- | --- |
| Sign-in and role redirects | `auth-role-redirect.e2e.ts`, `email-verification-guard.e2e.ts`, `magic-link-apply-return.e2e.ts` |
| Housing ownership and maintenance scope | `accommodation-ownership.e2e.ts`, `maintenance-rls.e2e.ts`, `campus-staff-reporting.e2e.ts` |
| Payments and privileged database behavior | `funded-payment-flows.e2e.ts`, `landlord-payout-gate.e2e.ts`, `definer-function-privileges.e2e.ts` |
| Accreditation evidence and decisions | `accreditation-checklist-additions.e2e.ts`, `accreditation-create-access.e2e.ts`, `accreditation-decision-reasons.e2e.ts`, `accreditation-wifi-points.e2e.ts` |
| Student/alumni privacy | `nexus-student-privacy.e2e.ts`, `alumni-privacy.e2e.ts` |
| Opportunities and role-scoped access | `opportunities-rls.e2e.ts`, `opportunities-update-rls.e2e.ts`, `opportunities-delete-rls.e2e.ts`, `opportunities-read-visibility.e2e.ts` |
| Emergency and scheduled endpoints | `emergency-alerts.e2e.ts`, `cron-endpoint-auth.e2e.ts` |

These are named guards, not proof that every associated rule is fully tested.
Before porting a suite, inspect its assertions and fixture setup; replace RLS
assumptions with equivalent PostgreSQL/server authorization tests.

## Route-family map (static, Increment 1)

Guard layers, verified by static reading: (1) layout `beforeLoad` in
`src/routes/admin/route.tsx`, `src/routes/portal.tsx`,
`src/routes/onboarding/route.tsx`; (2) per-page `<RequireModule>` module gates
via `PATH_TO_MODULE` in `src/lib/rbac.ts`; (3) `requireSessionAuth` middleware
in `src/lib/session-auth-middleware.ts` wrapping `*.server.ts` implementations;
(4) API routes use webhook signatures and `CRON_SECRET`; (5) Supabase RLS as
the data-plane guard. All five layers must be preserved or re-created in the
target platform.

| Family | Domain | Roles | Server operations | Tests |
| --- | --- | --- | --- | --- |
| Admin console (129 files under /admin) | Living | ADMIN_ROLES + per-module RequireModule | living, maintenance-*, escrow-*, billing, building-budget/noi .functions.ts | provider-pages-access, rbac-scoping, accreditation-*, maintenance-rls, provider-cross-residence |
| Admin Pay (/admin/growlink-pay, escrow-*, disbursements, ledger, reconciliation, funded-lists, funder-dashboard, bulk-run-history) | Pay | finance_officer, super_admin (+funder read) | pay-batches, pay-bulk-upload, pay-escrow, pay-funding, pay-funding-audit, pay-approval-audit, escrow-accounts/reconciliation, contractor-payments, landlord-payout | funded-payment-flows, landlord-payout-gate |
| Admin Nexus (/admin/nexus.*, opportunity-analytics) | Nexus | campus_admin, super_admin, university_staff, alumni_officer | nexus.functions.ts | opportunities-* RLS suite |
| Admin Thrive (/admin/thrive*, coach-*, support-programme) | Thrive | campus_admin, university_staff, super_admin | coach-messages-admin.functions.ts | (gap: none found) |
| Admin accounts/ops (users, role-matrix, access-check, bulk-*, audit-log, suspicious-activity, privacy-requests, data-grants, reseller*, provider-*) | cross-cutting | super_admin | admin-invites, bulk-accounts, alumni-partner-accounts | rbac-scoping |
| Student portal /portal/{home, housing*, maintenance, lease, transport, cleaning, safety, internet, reports, bursary, funding} | Living | PORTAL_ROLES via canOpenPortalArea | living, maintenance-completion-notify, internet-speed, bursary-intake | maintenance-rls, provider-residence-access |
| /portal/pay, /portal/funding | Pay | portal area "pay" | growlink-pay.functions.ts (wallet, approve/cancel/createPayAuthorization, requestPayCode) | funded-payment-flows |
| /portal/nexus* (10 files: coach, study-plan, alumni, linkedin, academic-goals) | Nexus | portal area "nexus" | nexus.functions.ts (computeMyMatches, dailyRecommendation, explainEligibility with custom requirePlannerAuth + AI gateway) | nexus-student-privacy |
| /portal/thrive | Thrive | portal area "thrive" | thrive escalation functions | (gap: none found) |
| Public marketing (/, /pay, /thrive, /nexus, /living.*, /opportunities.$id, /funders, /solutions) | mixed | public | loader does direct anon Supabase select on `opportunities` | opportunity-detail-404* |
| Auth/onboarding (/auth, /signup, /reset-password, /change-password, /security, /verification, /onboarding/*, /start) | cross-cutting | public → any | onboarding layout checks profiles.onboarded_at | email-verification-guard, auth-role-redirect |
| Capability-token links (/pay/confirm/$token, /complete/$token, /r/$code, /download, /download-bridge, /mcp) | Pay/Living/cross | token bearer, no login | pay-directives (readPayQrCode/confirmPayQrCode), notifyMaintenanceCompletedByToken, submitProviderInvoice | download-integrity |
| API webhooks (/api/public/payments/webhook — Paddle; webhooks/{whatsapp-inbound, message-status, report-email — Svix HMAC}; /speedtest public by design) | cross-cutting | signature/secret | paddle.server.ts verifyWebhook; service-role admin client | cron-endpoint-auth (partial) |
| API cron (/api/public/cron/{allocations-expire, maintenance-{alerts,digest,reminders}, pay-schedule-release, scrape-opportunities, thrive-alert-escalation}) | all pillars | x-cron-secret | maintenance-*, pay-escrow, security-audit .server.ts | cron-endpoint-auth.e2e.ts |

### Authorization findings from the route map

- `/mcp` (src/routes/mcp.ts): auto-generated route, no visible auth gate, and
  `trustForwardedHost/Proto: true`. Confirm whether the Lovable MCP package
  enforces auth via `/.well-known/oauth-protected-resource`; treat as a
  migration finding — do not port as-is.
- `/demo` + `src/lib/demo-login.functions.ts`: verify demo login is disabled in
  production before cutover.
- `/pay/confirm/$token` and `/complete/$token` are intentionally
  unauthenticated; their security rests on token entropy and one-time use.
  The replacement server must preserve single-use semantics and add explicit
  tests for replay attempts.
- `/api/public/speedtest` is intentionally public and accepts large POSTs;
  add rate limiting at the AWS boundary during migration.
- `/portal.*` leaf routes rely on the portal layout's `canOpenPortalArea` plus
  RLS with no per-route `beforeLoad`; acceptable, but every server function
  must self-gate (currently they do via `requireSessionAuth`) — keep that
  invariant as a rule in the target platform.

### Server-only code still in src/lib (candidates for src/server/)

Static count: 47 `*.server.ts` files and 72 `*.functions.ts` files (all using
`createServerFn`) live under `src/lib/`, versus only 2 server modules moved so
far (`src/server/nexus/`). This is the concrete scale of the `src/server/`
move: 119 server-side modules. Pay alone accounts for roughly 25 `pay-*` and
escrow/payout modules. Phase 5 folder moves should batch these by pillar,
not file-by-file.

## Static schema reconciliation (Increment 1)

Reconciled with text analysis of `supabase/migrations/` (329 files),
`drizzle/migrations/` (67 files) and the generated
`src/integrations/supabase/types.ts`. No database was connected.

- **Tables:** types.ts declares 219; Supabase migrations contain 189 unique
  `CREATE TABLE` names; **30 tables exist in types.ts with no Supabase
  `CREATE TABLE`** — at least one (`accreditation_wifi_tests`) is created by
  `drizzle/migrations/0047_accreditation_wifi_four_points.sql` instead. The two
  migration histories are interleaved in production, not sequential. Zero
  created-then-dropped tables; zero created tables missing from types.ts.
- **Functions:** 218 in types.ts; 239 distinct created in Supabase migrations;
  70 in types.ts never created there (e.g. `_landlord_payout_blockers`,
  `_notify_emergency`, `cancel_security_alert`, `can_manage_alumni`,
  `accreditation_missing_mandatory`) — these either live in the Drizzle
  history or were applied out-of-band. 91 created functions are absent from
  types.ts (mostly `tg_*` audit triggers and internal helpers, expected).
- **Views:** 1 (`accommodations_public`). **Enums:** 28.
- **Storage buckets** (referenced in migrations): maintenance-photos,
  accreditation-documents, accommodation-photos, lease-documents,
  verification-photos, thrive-evidence, application-documents,
  payment-request-documents, student-id-documents, job-documents (+ the
  finance-invoices private bucket named in application rules).
- **Conclusion:** `types.ts` is the best available current-schema inventory for
  reconstructing `drizzle/schema.ts`, but it cannot be trusted alone — 30
  tables and 70 functions must be sourced from the Drizzle history, and a live
  schema-only snapshot remains the only way to prove currency (accepted
  blocker). `drizzle/schema.ts` is blank and `drizzle.config.ts` reads
  `LOVABLE_DB_MIGRATION_URL`; both are unusable as-is.

## Lovable/Supabase per-file consumer inventory (Increment 1)

Static grep across TS/TSX (excluding generated `routeTree.gen.ts`).

### Lovable gateway call sites (61 files)

| Gateway | Endpoint | Files | Notes |
| --- | --- | --- | --- |
| Email (Resend connector) | connector-gateway.lovable.dev/resend/emails | 22 calls in ~21 files | Target: SES |
| AI | ai.gateway.lovable.dev/v1/chat/completions | 10 call sites (nexus.functions.ts, src/server/ai/application-ai.server.ts, cv.functions.ts, maintenance-insights, scraper) | Target: Bedrock |
| Twilio | connector-gateway.lovable.dev/twilio | 7 sites (messaging.functions.ts, live-relay, pay-notify, whatsapp-concierge) | Target: direct Twilio |
| Paddle | connector-gateway.lovable.dev/paddle | 1 site (paddle.server.ts) | Target: direct Paddle |
| Maps | connector-gateway.lovable.dev/google | 1 site | Target: direct Google Maps |
| MCP | src/lib/mcp/ (index, supabase, 6 tools) + src/routes/mcp.ts | 11 files | Replace or retire |
| Cloud Auth | src/integrations/lovable/index.ts + previewAuthStorage.ts | 2 files | Target: Clerk |
| App URL hard-coding | campusnest-fintech-sa.lovable.app | 14 occurrences | Must become env-configured origin |

### Supabase usage

- **Client creation:** only 15 files create/hold clients — a small, centralized
  surface, favorable for the Drizzle/AWS swap.
- **Auth:** 20 files use signIn*/getSession/onAuthStateChange; `src/start.ts`
  attaches session auth globally.
- **Direct queries (`.from()`):** heaviest consumers are the Pay server
  modules — pay-payments (54), pay-batches (37), pay-funding (35),
  growlink-pay (31), pay-catalogue (29), internet-speed (28),
  escrow-accounts (27), pay-escrow (26), plus admin/bulk-import.tsx (25) and
  pay-bulk-upload (24).
- **RPC:** 107 distinct functions invoked from TypeScript; most-called are
  `has_role` (24 sites), `is_pay_operator` (6),
  `get_maintenance_accommodation_options` (5), `my_staff_departments` (4),
  `partner_is_verified` (3), `current_student_id` (3).
- **Storage:** 38 files use storage upload/signed-URL APIs.
- **No `.tsx` file references a service-role key** (checked); the admin
  service client lives in `src/integrations/supabase/client.server.ts`.
  One caveat: the public demo-login server function
  (`src/lib/demo-login.functions.ts`) uses that admin client from a public
  endpoint — allow-list-only (4 fictional accounts) and fails closed, but it
  must be verified as disabled in production.

## Rebuild status (code-only, as of 1 Dec 2026)

The Lovable/Supabase rebuild code-only work is complete; services are to be
connected by the owner per `PROVIDER_CONNECTIONS.md`.

- **Drizzle schema:** `drizzle/schema.ts` reconstructed from both migration
  histories (219 tables, 28 enums) via `scripts/generate-drizzle-schema.ts`
  (regenerable; warnings in `drizzle/schema-generation-report.txt`).
  `drizzle.config.ts` reads `DATABASE_URL`.
- **Gateway swap:** 29 of 33 Lovable gateway files now call owned adapters
  (`src/server/email/ses.server.ts`, `messaging/twilio.server.ts`,
  `ai/bedrock.server.ts`, `integrations/maps.server.ts`). The SES adapter
  accepts optional `from` (falls back to `AWS_SES_FROM_EMAIL`) and both email
  functions return `{ id: string | null }`.
- **Deliberately remaining on the Lovable AI gateway (4 files):**
  `building-noi.functions.ts`, `maintenance-insights.functions.ts`,
  `residence-insights.functions.ts` and `live-relay.server.ts` all STREAM
  SSE deltas; the Bedrock adapter cannot stream. Each carries a
  `TODO(bedrock-streaming)` marker. Decision needed: add a Bedrock streaming
  adapter (ConverseStream) or accept non-streamed responses with a spinner.
- **Validation:** `bunx tsc --noEmit` clean; `bun run build` passes
  (~29 s, nitro node-server preset). Unit/e2e suites and live-provider
  behaviour remain unexercised until services are connected.
- **Not yet migrated (deliberate):** the Supabase data plane — ~355 source
  files still import `src/integrations/supabase/*` for queries/RLS. This is
  the data-layer cutover and is gated on the owner connecting RDS + Clerk
  (connection order in `PROVIDER_CONNECTIONS.md`).

## Coupling and migration evidence


- Static search found roughly 853 Supabase auth/storage/data/RPC references
  across 317 project files. This is a reference count, not a count of distinct
  queries or migration work items.
- A separate TypeScript/TSX-only integration scan found direct Supabase
  package/integration references in 363 source files, confirming that this is a
  broad data-layer migration rather than a client-wrapper swap.
- Supabase is currently used for authentication, database API access, RLS,
  functions/triggers, and storage. Existing test documentation explicitly
  relies on RLS behavior.
- Supabase migration search found 1,834 DDL/RLS/function-pattern matches in
  258 SQL files. These are pattern hits, **not** counts of unique or currently
  active database objects. The applied schema and database functions must be
  verified against a safe schema-only snapshot or approved database access.
- The generated `src/integrations/supabase/types.ts` is about 464 KB / 15,044
  lines and declares 219 public tables, 1 view, and 155 functions. This is a
  useful static inventory, not proof of the deployed schema. A separate
  migration scan finds 189 unique table identifiers in `CREATE TABLE`
  statements, 744 historical `CREATE POLICY` statements, 320 function
  definitions, 213 trigger definitions, and 189 RLS-enable statements. These
  are historical statement counts and can include replaced/dropped objects;
  reconcile them with the generated types and a safe live schema snapshot.
- Lovable is present in build configuration and runtime service calls. Current
  source paths include AI workflows, notification gateways, maps, Paddle
  proxying, and MCP/OAuth routes. Each needs an owner and replacement or
  retirement decision before removal.
- Source-level provider scan (TypeScript/TSX only; match counts are not unique
  integration workflows):

  | Current coupling | Static matches | Replacement / decision |
  | --- | ---: | --- |
  | Lovable AI gateway | 10 source files | Amazon Bedrock; include text, multimodal document, and live voice/chat capability evaluation |
  | Lovable email gateway | 22 calls in 21 files | Amazon SES |
  | Lovable Twilio gateway | 7 files | Direct Twilio |
  | Lovable Paddle gateway | 1 file | Direct Paddle SDK/API or explicitly retire |
  | Lovable Maps gateway | 1 file | Direct Google Maps or explicitly retire |
  | Lovable MCP package/routes | 11 source files, including generated route tree | Confirm external consumers; replace or retire |
  | Lovable Cloud Auth | 2 source files | Clerk; preserve OAuth/account flows |
  | Adzuna | 0 matches | Add as a planned Nexus job-source adapter |

- `src/start.ts` globally attaches Supabase session auth to server functions.
  `src/lib/session-auth-middleware.ts` also carries and validates session
  tokens; both are part of the authentication boundary, not disposable
  integration wrappers.
- `src/lib/rbac.ts` contains the application role and module access maps. Its
  UI-level visibility is not a substitute for database/server authorization.
  Preserve the matching RLS and server checks when moving permissions to Clerk
  and PostgreSQL.
- AI gateway call paths include opportunity scraping, live voice/chat,
  application document review, CV assistance, Nexus/Living/support workflows,
  and maintenance/residence insights. The scraper currently reads configured
  web pages, uses AI to extract candidates, and stages inactive drafts; the
  initial scan found no Adzuna adapter.
- No Adzuna references were found in the initial source search. Treat Adzuna
  as a planned Nexus job-source integration, not an already implemented
  provider.
- Correction: `drizzle.config.ts` and 67 historical Drizzle migrations exist,
  but `drizzle/schema.ts` is intentionally blank (60 bytes), and the config
  reads a Lovable-specific migration URL. There is not yet a usable Drizzle
  application schema or standalone owned database configuration. The 329
  Supabase migrations remain the dominant schema/security history.
- The Drizzle history is not just schema boilerplate: static parsing found 30
  unique table names in `CREATE TABLE` statements, 114 historical policy
  creates, 146 function definitions, and 41 trigger definitions across its 67
  files. These may overlap with Supabase objects; do not add the two histories'
  counts together or choose one as canonical without object-level comparison.

## Security finding addressed

The existing `.gitignore` did not contain rules excluding `.env` files. Ignore
rules have now been added for `.env` and `.env.*`, with an exception for
`.env.example`. Environment file contents were not read or included in this
inventory.

Ignore rules do not untrack files that were already committed. The initial
workspace context reports that this directory is not a Git repository, so
tracked-file status could not be verified. Before publishing or connecting
repository history, verify that environment files are untracked and rotate any
credentials that have been exposed.

## Validation baseline and current blockers

| Check | Result |
| --- | --- |
| Static route, folder, and migration inventory | Complete; route map, consumer inventory and schema reconciliation recorded |
| Node.js / npm / Bun availability | Bun 1.4.5 installed; Node.js/npm were not separately installed |
| `node_modules` | Installed from committed `bun.lock` with `bun install --frozen-lockfile` |
| TypeScript check | Pass (`bun x tsc --noEmit`) |
| Unit tests | Pass: 33 files, 278 tests |
| Production build | Pass (2026-11-29): direct TanStack Start, React, Tailwind, TypeScript and Nitro Node configuration replaces the Lovable Vite wrapper; client and SSR builds complete |
| Lint | Recorded 29,713 problems (29,627 errors and 86 warnings) across the repository; baseline is not clean |
| Live database schema and applied migrations | Not verified; requires a safe schema snapshot or approved access |
| RLS/security regression suites | Attempted 2026-11-29; blocked before execution because no backend service-role credential is configured |
| Performance baseline | Measured on a warmed local dev server: `/` 144ms, `/auth` 52ms, `/portal/home` 53ms, `/living` 102ms, `/nexus` 75ms; cold `/` first warm-up returned 500 then returned 200 on retry |
| Provider connection inventory | Documented in `PROVIDER_CONNECTIONS.md`; account credentials remain external |

No secrets were read to determine these blockers. Do not paste environment
values into logs, chat, source control, or this inventory.

## Remaining work to close Increment 1

1. ~~Provide a supported local Node/Bun toolchain and install exactly from the
   committed lockfile.~~ **Complete (2026-11-29):** installed Bun 1.4.5 and
   project dependencies with `bun install --frozen-lockfile`.
2. Run and record lint, unit tests, and production build. **Partial:** unit
   tests and TypeScript check pass; `vite.config.ts` now uses direct owned
   plugins with the Nitro `node-server` preset and the production build passes.
   Repository-wide lint still requires cleanup and is not yet a clean baseline.
3. ~~Obtain a schema-only database snapshot or approved read-only inspection.~~
   **Still blocked:** local tools are installed, but no database service was
   provisioned or connected. The static reconciliation above is the current
   schema evidence; a live snapshot remains required before any Phase 2 data
   migration.
4. ~~Complete the route-to-domain/role/server-operation/test map and the
   Lovable/Supabase per-file consumer inventory.~~ Complete (see sections
   above).
5. Capture representative route/query/provider performance baselines.
   **Still blocked:** requires a working production build, running app, and
   representative data.

**Increment 1 status: not yet closed.** Static discovery is complete — route
map, consumer inventory, and schema reconciliation are recorded. Unit tests,
TypeScript validation, the owned production build, lint capture, and local
development-route timing pass or are recorded as baselines. The live schema
snapshot and RLS/security suites remain prerequisites before this increment can
be accepted; they are blocked specifically by the absence of approved database
and target-RDS credentials in this environment, not by a repository failure.

## Historical no-Supabase target decision (superseded 2026-12-05)

Supabase is not an accepted runtime provider. The target is Clerk for identity,
RDS PostgreSQL plus Drizzle for data, S3 for files, SES for email, Bedrock for
AI and direct Twilio/Paddle/Adzuna/Google integrations. The repository still
contains legacy Supabase consumers and migration files that must be replaced or
removed in bounded vertical slices; those consumers are migration debt, not a
continuing platform dependency to retain. Provider setup is documented in
`PROVIDER_CONNECTIONS.md` with no Supabase section or credentials.

## Historical Next.js / AWS Amplify migration notes (superseded 2026-12-05)

Direction change: move from TanStack Start to Next.js (App Router) and host on
AWS. The TanStack/Supabase app keeps working untouched while pages move over
one vertical slice at a time. Both builds live in the same repo:

| | Legacy (TanStack) | New (Next.js) |
| --- | --- | --- |
| Pages | `src/routes/` | `src/app/<section>/<page>/` |
| Dev / build | `bun run dev` / `bun run build` | `bun run dev:next` / `bun run build:next` |
| TS config | `tsconfig.json` | `tsconfig.next.json` (extends it) |
| CSS | `@tailwindcss/vite` | `@tailwindcss/postcss` (`postcss.config.mjs`) |

### Slice 1 — public shell, legal pages, health check (verified)

- Next.js 16.5 root layout, 404 and error pages, shared site header/footer/
  back button in `src/components/shared/`.
- `/privacy-policy` and `/terms-of-use` render from one content module per page
  (`src/app/<page>/<page>-content.tsx`); the legacy TanStack routes import the
  same module, so the two apps cannot drift.
- `/api/health` payload is shared (`src/server/platform/health.ts`).
- Brand logo copied to `public/brand/` because Lovable's `/__l5e/` asset path
  does not exist on AWS. Other `*.asset.json` consumers (6 files, videos,
  posters) still need the same treatment when their pages move.
- Verification: `bunx tsc --noEmit` clean; legacy `bun run build` passes;
  `bun run build:next` passes; `bun run test:next-public-pages` 25/25 against a
  production `next start`; new unit test `tests/unit/platform-health.test.ts`.
- Known pre-existing failure, unchanged by this slice:
  `tests/unit/whatsapp-inbound.test.ts` fails on the untouched baseline
  (`Route.server.handlers` undefined).
- Deliberately not moved yet: sign-in state in the header (always shows
  signed-out links until the auth slice), idle sign-out, student privacy
  freeze, usage tracking, toasts. Each moves with the slice that needs it.

### Region findings (checked against AWS endpoint docs, 2026-12-04)

Target region for South African personal/financial data is `af-south-1`.

| Service | af-south-1 |
| --- | --- |
| Amplify Hosting (`amplify` endpoint table) | **Not listed** — nearest listed regions are eu-west-1/eu-west-2/eu-central-1 |
| Amplify Studio / backend (Gen 1 backend) | **Not listed** |
| Amazon Location Service | **Not listed** |
| Cognito user pools | Listed |
| Bedrock | Available since Nov 2025 (model availability per model not yet checked) |
| S3, SES, RDS/Aurora, Secrets Manager, CloudWatch, EventBridge | Not yet verified in this pass |

**Decision (owner, 2026-12-04): host in the EU.** Proposed region: `eu-west-1` (Ireland), which has Amplify Hosting, Cognito, Bedrock and Amazon Location. Frankfurt (`eu-central-1`) is the alternative. Still to confirm: that the database (RDS) and S3 also go in the same EU region (a Cape Town database behind EU servers would add ~150ms to every query), and POPIA cross-border review for student/financial data. Nothing is provisioned yet; `amplify.yml` is the build spec for when the Amplify app is created.

Original finding: Amplify Hosting cannot run the app in Cape Town. Hosting outside
South Africa would put server-rendered student/financial data in another
region, which needs an explicit owner decision. Alternatives that stay in
af-south-1 (to be confirmed): Next.js on ECS Fargate + ALB (the plan already in
`PROVIDER_CONNECTIONS.md`), with CloudFront in front. Decision pending.
Google Maps stays until the region/geocoding question is settled.

### Not done / not claimed

No AWS deployment, no live database or Cognito/RDS connection, no data
migration. Amplify Gen 2 data/auth (DynamoDB/AppSync) does not fit this app's
219-table PostgreSQL schema with triggers and functions; the plan remains
RDS/Aurora PostgreSQL + Drizzle with Cognito (replacing Clerk) — Cognito choice
is also pending owner confirmation.

### Region and POPIA gate (owner answers, 2026-12-04)

- Confirmed: app hosting, database (RDS) and file storage (S3) all go in one EU region; proposed `eu-west-1` (Ireland).
- **Gate: POPIA cross-border review has NOT been done.** Until it is completed and approved, no real student, financial, identity or health data may be loaded into AWS (no production data migration, no pointing production traffic at the EU stack). Code, migrations and tests using synthetic data are allowed.
- Owner action: complete the POPIA section 72 transfer review and record the outcome here, then update the privacy policy wording if needed.

### Slice 2 — static marketing pages (verified 2026-12-04)

Moved to `src/app/`: `/about`, `/funders`, `/solutions`, `/pay`, `/nexus`, `/thrive`.
`/about` shares its text with the legacy route (`about-content.tsx`); the others are Next.js copies because they contain router links. **Until the legacy routes are deleted, a text change to these pages must be made in both places.** New shared Next.js components: `ecosystem-diagram` and `pillar-cross-links` in `src/components/shared/`; a second logo copied to `public/brand/`.

Verification: type-check, legacy build, Next build (10 routes) and `test:next-public-pages` (88 checks) pass; unit suite 279 pass, with the same pre-existing `whatsapp-inbound` failure.

Still on TanStack only:
- `/` (home) and `/demo`: their videos and posters are hosted on Lovable's CDN, so they need an S3/CloudFront asset-hosting step first.
- `/contact`: needs the SES email slice.
- `/living*`, `/opportunities*`, all auth, portal and admin pages.

The Next.js header links to these, so they 404 in the Next.js app until moved. `amplify.yml` is the Amplify Hosting build spec and is untested until an Amplify app exists in the EU region.

Planned order: asset hosting (S3 + CloudFront) → home and demo → contact + SES → Cognito sign-in → public opportunities (needs a decision on anonymous reads) → portal and admin by pillar.

### Slice 3 — Cognito as an available auth provider; RDS-ready database client (code-only, 2026-12-04)

Done in code and covered by offline unit tests (no AWS account, no network, synthetic keys only):

- `src/server/auth/cognito.server.ts` verifies Cognito access/ID tokens (signature, issuer, expiry, app client) with `aws-jwt-verify`; invalid tokens return `null`. Cognito groups are mapped to `roles`, but roles are never the only authorization check.
- `src/server/auth/auth-provider.ts` picks the provider from `AUTH_PROVIDER` (`clerk` | `cognito`). If the requested provider is not fully configured the result is `none`; there is no silent fallback to another identity system. Unset keeps today's behaviour (Clerk first).
- `src/server/auth/authenticate.server.ts` is the single `authenticateRequest` / `requirePrincipal` entry point. Clerk remains available and is untouched.
- `src/server/db/connection-options.ts` + `client.ts`: TLS is on by default for any non-local host (RDS requirement), optional certificate verification with `DATABASE_SSL=verify` + `DATABASE_SSL_CA`, and a bounded pool (`DATABASE_POOL_MAX`).
- `/api/health` now reports `database` from `DATABASE_URL` alone and `auth` as `clerk-configured`, `cognito-configured` or `not-configured`; still no values.
- Tests: `auth-provider.test.ts` (12), `db-connection-options.test.ts` (6), `platform-health.test.ts` (4). Unit suite 298 pass; only the pre-existing `whatsapp-inbound` file fails.

Not done, and why this is not a database "conversion":
- The Drizzle schema (219 tables, 28 enums) and the Postgres client already existed. What remains is moving ~355 files from the Supabase client to Drizzle/SQL, re-creating RLS as server-side checks, and re-creating 107 database functions. That needs a live disposable PostgreSQL to test against; none is available here, and each pillar must be cut over and verified separately.
- No Cognito user pool exists yet. Sign-in screens, password reset, MFA, invitations and importing existing users are not built; the browser still signs in through Supabase/Clerk.
- Nothing was run against a real Cognito pool or RDS instance, so neither is claimed working end to end.

Owner/AWS actions to unblock: create a Cognito user pool and app client in the chosen EU region (set `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `AUTH_PROVIDER=cognito` in the Amplify console), create a disposable RDS PostgreSQL instance for testing, and complete the POPIA review before any real data is loaded.
