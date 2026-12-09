# Provider Connections

Supabase is the system of record for application data and identity. The app
uses Supabase PostgreSQL, Auth, Row Level Security (RLS), database functions
and triggers, and private Storage buckets. Do not configure a separate RDS
database, Drizzle runtime, Clerk, Cognito, or S3 for these responsibilities.

Supabase does not host this React/TanStack application or replace external
services such as payments, SMS, maps, or the AI model provider. Keep those
integrations in the app's server-only adapters.

## 1. Supabase project

Create separate development, test, and production projects. Select a region
approved for the data handled by that environment; complete the POPIA and
cross-border review before placing real personal data in a new region.

Configure these application variables in local `.env` files and the hosting
provider's encrypted environment settings:

| Variable | Use | Exposure |
| --- | --- | --- |
| `SUPABASE_PROJECT_ID` | Project reference for tooling | Non-secret |
| `SUPABASE_URL` | Server-side Supabase API URL | Non-secret |
| `SUPABASE_PUBLISHABLE_KEY` | Server-side public/anon client key | Non-secret |
| `SUPABASE_SERVICE_ROLE_KEY` | Trusted server-only admin operations; bypasses RLS | Secret |
| `VITE_SUPABASE_URL` | Browser Supabase API URL | Non-secret |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser client key; RLS still applies | Non-secret |

`SUPABASE_ANON_KEY` and `VITE_SUPABASE_ANON_KEY` are accepted by some legacy
paths while configuration is being standardized. Prefer the publishable-key
names above. Never use a secret/service-role key in a `VITE_*` variable or
browser bundle.

User requests must use their authenticated Supabase session and rely on RLS.
Use the service-role client only inside trusted server handlers for operations
that require it. Keep authorization, ownership, institution, residence,
department, and building checks in database policies/functions or trusted
server code; a hidden UI control is not authorization.

## 2. Database schema and migrations

All application schema changes belong in `supabase/migrations/`. This folder
contains the original Supabase history and the restored migrations previously
held under `drizzle/migrations/`; the latter directory is retained only as an
archive and must not be applied independently. Keep RLS policies, grants,
constraints, indexes, functions, triggers, and required extensions in versioned
SQL migrations.

The application does not need `DATABASE_URL`. Use the Supabase CLI for direct
database administration, local development, and migrations:

```text
supabase login
supabase start
supabase status
supabase db reset
supabase link --project-ref <project-ref>
supabase migration list --linked
supabase db push --dry-run
```

Only run `supabase db push` after reviewing the dry run and confirming that the
remote migration history and schema match the repository. Back up production
first. If migrations have previously been applied outside this repository,
reconcile the remote migration history with `supabase migration repair` or a
reviewed baseline before pushing; do not blindly replay schema changes against
a live project.

After applying migrations to a local or dedicated test project, regenerate the
client types when schema types change:

```text
supabase gen types typescript --local --schema public > src/integrations/supabase/types.ts
```

Run unit tests with `bun run test:unit`. Run `bun run test:rls` only against a
dedicated disposable Supabase test project with `SUPABASE_URL`,
`SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` configured. These
tests create and remove test data; never point them at production.

## 3. Supabase Auth

Supabase Auth is the only application identity provider. Configure:

- Site URL and every local, preview, and production redirect URL.
- Email/password sign-in, email verification, password reset, and session
  lifetime.
- Approved OAuth providers and MFA only when their credentials and redirect
  URLs are configured.
- Custom SMTP for production verification and recovery emails, with SPF, DKIM,
  DMARC, bounce handling, and rate limits configured at the mail provider.
- Supabase Auth's server-side rate limits. CAPTCHA is still a release gate:
  the application does not yet obtain or send CAPTCHA tokens for signup,
  password sign-in, magic links, or password resets. Choose a provider, wire
  tokens through those flows, then configure the matching site key and secret
  in the Supabase Auth dashboard before enabling required CAPTCHA there.

The project Auth settings and server environment must use the same Supabase
project. Keep role and tenant authorization in RLS and database functions;
client metadata alone is not trusted.

## 4. Supabase Storage

Use Supabase Storage for application uploads and signed downloads. The app
already uses it for maintenance and residence photos, accreditation and
verification documents, application and lease documents, finance invoices,
and other private files.

Define buckets and `storage.objects` policies in SQL migrations. Keep identity,
finance, application, verification, lease, and evidence buckets private;
public access is limited to content explicitly intended for public display.
Scope private paths and policies by the owning student, residence, institution,
building, or job. Issue short-lived signed URLs only after authorization.

Do not add S3 buckets or credentials for files handled by Supabase Storage.

## 5. Supabase database capabilities

- **RLS, SQL functions, and triggers:** use PostgreSQL policies and routines
  for row-level access and invariants that must hold for every caller.
- **Scheduled SQL:** use Supabase's supported `pg_cron` extension for
  database-only scheduled work. Existing application jobs and provider
  callbacks still require the app host and `CRON_SECRET`.
- **Edge Functions:** use for new small Deno-compatible endpoints when they
  benefit from running beside Supabase. The existing app server contains
  Node-specific integrations and is not automatically replaced by Edge
  Functions.
- **Realtime:** enable only for features that need live subscriptions; normal
  reads and writes continue through the Supabase client and RLS.

## 6. External providers Supabase does not replace

Keep credentials server-side and configure only providers required by active
features:

| Provider | Purpose | Environment variables |
| --- | --- | --- |
| AWS SES or the configured mail adapter | Application notifications; may also provide custom SMTP for Supabase Auth | `AWS_REGION`, `AWS_SES_FROM_EMAIL`, sender addresses, or existing mail-provider credentials |
| AWS Bedrock / existing Lovable streaming gateway | AI and streaming workloads not provided by Supabase | `AWS_REGION`, `AWS_BEDROCK_MODEL_ID`, `LOVABLE_API_KEY` where still used |
| Twilio | SMS and WhatsApp | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, sender IDs, webhook tokens |
| Paddle | Payments and signed webhooks | `PADDLE_*`, `PAYMENTS_*` |
| Bank ownership verification (AVS/KYC) | Independent verification evidence required before landlord payout | Provider integration and credentials; not configured |
| Google Maps | Browser maps and server geocoding | Restricted browser key and server `GOOGLE_MAPS_API_KEY` |
| Adzuna | Opportunity sourcing | `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` |

Supabase does not replace these third-party APIs. Validate webhook signatures,
make retries bounded and observable, and keep payment writes idempotent.

## 7. Hosting and health

The application still needs a compatible Node/React host; Supabase is its
backend, not its frontend host. Set application secrets in that host's
encrypted environment settings, never in `amplify.yml` or source control.

`GET /api/health` reports whether Supabase database/Auth configuration is
present without returning URLs or keys. It does not expose database credentials
or prove that every external provider is reachable.

## 8. Provider completion gate

A connection is complete only when:

- credentials are stored outside source control and production values are
  scoped to the production project;
- no server secret enters browser code;
- RLS and database invariants are preserved by local migrations and verified
  against a dedicated test project;
- provider failures are surfaced and logged, with bounded timeouts/retries;
- webhook signatures and replay protections are tested; and
- an authorized positive case and an unauthorized negative case pass.
