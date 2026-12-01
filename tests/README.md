# Access-control tests

These suites drive the real Data API as freshly-created signed-in users to prove
RLS policies, GRANTs and role checks behave as intended.

## Running

```bash
bun run test:rls                       # whole suite (what CI runs)
bun run test:rls --only opportunities  # filter by suite name
```

Required env (also the CI repository secrets):

- `SUPABASE_URL` (or `VITE_SUPABASE_URL`)
- `SUPABASE_SERVICE_ROLE_KEY` — used only to create/remove fixtures
- `SUPABASE_PUBLISHABLE_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY` / `VITE_SUPABASE_ANON_KEY`)

Every suite creates its own users, orgs and rows and deletes them afterwards.

## Suites in CI (`tests/run-rls-suite.ts`)

| Suite | Covers |
| --- | --- |
| `maintenance-rls` | students only see/raise tickets for their own room or building; staff roles gated by `has_role` |
| `opportunities-rls` | only employers with a verified org (and admins) can create listings |
| `opportunities-update-rls` | non-owners and students cannot edit listings |
| `opportunities-delete-rls` | delete rights per role and ownership |
| `opportunities-delete-visibility` | deleted listings vanish from every read path |
| `provider-residence-access` | only the signed-in provider who owns an accredited residence can read/edit it and its rooms; anon, students and other providers are blocked; unverified partners fail the console gate |
| `opportunity-delete-audit` | deletions are logged; only super/campus admin and finance officer can read the metadata; log is append-only |

Browser-driven suites (`test:auth-role-redirect`, `test:opportunity-detail-404`)
need a running app and are run manually, not in this CI job.

## Adding a suite

1. Create `tests/<name>.e2e.ts` following the existing pattern (service-role
   fixtures, signed-in clients, `check(name, pass, detail)` output, cleanup in
   `finally`, non-zero exit on failure).
2. Add a `test:<name>` script to `package.json`.
3. Register it in the `SUITES` array in `tests/run-rls-suite.ts` so CI runs it.

Whenever a migration touches a policy, GRANT or role check, add or extend a
suite in the same change.

## Security regression suites

- `bun run test:residence-photos-rls` — residence photos are readable publicly
  only while the residence is accredited; owners keep access to their own
  non-accredited residences, other providers and unrelated students do not.
- `bun run test:definer-function-privileges` — every public-schema trigger
  function and internal privileged routine is unreachable through the Data API
  for both `anon` and authenticated users; token-gated provider routines refuse
  invalid job tokens; users cannot self-grant roles.

Both are part of `bun run test:rls`.

## Accessibility suite (`tests/a11y-axe.e2e.ts`)

Runs axe-core through Playwright over the public routes in **both light and dark
mode** and fails on any WCAG 2.1 A/AA violation — this is the regression guard
for the colour-contrast tokens and the ARIA work (accessible names, labels,
live regions).

```bash
bun run dev                      # app must be reachable
bun run test:a11y                # all routes, both colour schemes
bun run test:a11y --only /auth   # single route
bun run test:a11y --light        # one colour scheme
```

Env: `APP_URL` (default `http://localhost:8080`), optional `CHROMIUM_PATH` to
reuse an existing Chromium build instead of downloading one.

CI: `.github/workflows/a11y.yml` runs it on every push and pull request.
Routes are listed in `ROUTES`; add new public pages there. Only two rules may be
skipped, via `DISABLED_RULES`, and each entry must carry a written reason.

## Download integrity suite (`tests/download-integrity.e2e.ts`)

Browser-side checks that every generated file is usable: accreditation reports
(PDF + CSV), asset intake/exit (check-in/out) reports, the asset register CSV and
all CSV/XLSX bulk templates. For each artefact it asserts the download event
actually fires, the extension is right, the MIME type is correct (never
`octet-stream`), the bytes match the format signature (`%PDF-`, `PK\x03\x04`,
UTF-8 text) and the on-disk bytes match the in-page record.

```bash
bun run dev                              # app must be reachable
bun run test:downloads                   # all artefacts
bun run test:downloads --only assets     # by group or name substring
```

Env: `APP_URL` (default `http://localhost:8080`), `CHROMIUM_PATH`, `DOWNLOAD_DIR`.
Instrumentation lives in `src/lib/download-audit.ts`, fed by `saveBlob`; it only
records when running in dev or when a test sets `window.__growlinkDownloadAudit`.

## Security regression suites

- `bun run test:cron-auth` — audits every `src/routes/api/public/cron/*` route
  (fail-closed 503 when `CRON_SECRET` is unset, 401 on a bad `x-cron-secret`,
  guard before privileged imports) and live-probes each endpoint with missing,
  empty, wrong and query-string secrets. Guards `cron_fail_open_secret`.
- `bun run test:email-verification` — proves `confirmEmailForSignIn` only
  confirms an account when the caller supplies the correct password, no-ops
  when verification is required, and never touches confirmed/unknown accounts.
  Guards `unauth_email_confirm`.

Both are also part of `bun run test:rls`.
- `bun run test:rbac-scoping` — proves room assets, room asset templates,
  accreditation applications/documents/inspections/checklists/remediations and
  institution links are scoped to the owning provider, with read-only access for
  staff/students and accredited-only public visibility.
