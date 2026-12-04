# Grow-Link Provider Connections

Grow-Link uses AWS for infrastructure and storage, Clerk for identity, RDS
PostgreSQL for data, and owned server adapters for external providers. This
repository does not use Supabase as a runtime provider or database.

Never commit secret values. Put production secrets in AWS Secrets Manager or
the deployment platform's encrypted environment. Use `.env.example` only for
variable names and safe placeholders.

> **Hosting update (2026-12-04):** the app is moving to Next.js on AWS Amplify
> Hosting in an EU region (proposed `eu-west-1`), because Amplify Hosting is not
> available in `af-south-1`. Database and storage go in the same EU region.
> **No real personal data may move to AWS until the POPIA cross-border review is
> complete.** The ECS Fargate plan below is the fallback if Amplify proves
> unsuitable. Details: `REVERSE_ENGINEERING_INVENTORY.md`.

## Connection order

1. AWS account and region
2. RDS PostgreSQL and Drizzle
3. Clerk
4. S3, SES and Bedrock
5. Twilio
6. Paddle
7. Google Maps
8. Adzuna
9. Webhooks and cron schedulers

Health endpoint: `GET /api/health`

## 1. AWS foundations

Create an AWS account and select one primary region.

| Variable | Purpose |
| --- | --- |
| `AWS_REGION` | AWS service region |
| `AWS_S3_BUCKET` | Private application file bucket |
| `AWS_SES_FROM_EMAIL` | Verified SES sender |
| `AWS_SES_CONFIGURATION_SET` | Optional SES event configuration |
| `AWS_BEDROCK_MODEL_ID` | Bedrock model identifier |
| `AWS_CLOUDWATCH_LOG_GROUP` | Application log group |

Recommended deployment:

- ECS Fargate behind an Application Load Balancer
- RDS PostgreSQL in private subnets
- Private S3 buckets and scoped IAM policies
- SES for transactional email
- Bedrock for AI
- CloudWatch for structured logs and alarms
- AWS Secrets Manager for runtime credentials

The application node-server build must have its health check wired to
`/api/health`. AWS credentials must not be exposed through `VITE_*` variables.

## 2. RDS PostgreSQL / Drizzle

Set:

```text
DATABASE_URL=
```

Create the target database through RDS or a disposable PostgreSQL instance.
Reconstruct the owned Drizzle schema and migrations from verified domain
requirements and a schema-only export of the historical data source.

Required migration work:

- Tables, views, indexes, constraints and enums
- Privileged database functions and triggers
- Authorization transactions and server-side role checks
- Financial ledgers and escrow invariants
- Emergency alert, accreditation, privacy and payout gates
- Row-count, financial and storage reconciliation

No Supabase URL or service-role key is required.

## 3. Clerk

Set:

| Variable | Purpose |
| --- | --- |
| `CLERK_PUBLISHABLE_KEY` | Browser authentication |
| `CLERK_SECRET_KEY` | Server token verification |
| `CLERK_WEBHOOK_SECRET` | User lifecycle webhook verification |

Configure:

- Password sign-in and password reset/change
- Email verification
- Google and Apple sign-in if approved
- MFA
- Invitations and account linking
- Existing application role assignments
- Stable internal-user identity mapping

Authorization must not rely on Clerk metadata alone. Every mutation must
verify the caller in a trusted server operation and then enforce role,
ownership, institution, residence, department and building scope.

## 4. Amazon S3

Set:

```text
AWS_REGION=
AWS_S3_BUCKET=
```

Use private buckets or scoped prefixes for:

- maintenance photos
- accreditation documents
- accommodation photos
- lease documents
- verification photos
- Thrive evidence
- application documents
- payment request documents
- student identity documents
- job documents
- private finance invoices

Rules:

- Generate signed upload and download URLs only in server code.
- Encrypt server-side.
- Validate MIME type and size.
- Preserve GPS and stamped-photo evidence metadata.
- Never expose AWS credentials to browser bundles.
- Scope finance invoice access by building finance rights.

## 5. Amazon SES

Set:

```text
AWS_REGION=
AWS_SES_FROM_EMAIL=
AWS_SES_CONFIGURATION_SET=
APPLICATION_FROM_EMAIL=
REPORT_FROM_EMAIL=
MAINTENANCE_FROM_EMAIL=
BILLING_FROM_EMAIL=
PARTNER_ENQUIRY_TO=
BULK_RUN_SUMMARY_EMAIL=
```

Before sending:

- Verify the sender domain or identities.
- Configure SPF, DKIM and DMARC.
- Configure bounce and complaint handling.
- Configure delivery and reputation alarms.
- Preserve notification preferences and application branding.

Email webhooks must validate provider signatures and be replay-safe.

## 6. Amazon Bedrock

Set:

```text
AWS_REGION=
AWS_BEDROCK_MODEL_ID=
```

Bedrock workloads include:

- opportunity scraping and extraction
- CV and application assistance
- chatbot and coach behavior
- maintenance and residence insights
- structured report analysis
- live voice integration, if retained

Before cutover:

- Enable and test the selected model.
- Validate structured JSON outputs.
- Set quotas and cost alerts.
- Add timeouts and bounded retries.
- Preserve privacy boundaries.
- Do not return success-shaped responses on provider failure.

Do not add an OpenAI dependency.

## 7. Twilio

Set:

| Variable | Purpose |
| --- | --- |
| `TWILIO_ACCOUNT_SID` | Twilio account |
| `TWILIO_AUTH_TOKEN` | Twilio API secret |
| `TWILIO_SMS_FROM` | SMS sender |
| `TWILIO_WHATSAPP_FROM` | WhatsApp sender |
| `TWILIO_INBOUND_TOKEN` | Inbound webhook token |
| `TWILIO_STATUS_TOKEN` | Status webhook token |

Webhook endpoints:

```text
/api/public/webhooks/whatsapp-inbound?token=<TWILIO_INBOUND_TOKEN>
/api/public/webhooks/message-status?token=<TWILIO_STATUS_TOKEN>
```

Inbound messages must be persisted in the residence inbox before returning
concierge replies. A staff `HUMAN` handoff must keep the conversation available
to staff.

## 8. Paddle

Set sandbox and live credentials separately:

```text
PADDLE_SANDBOX_API_KEY=
PADDLE_LIVE_API_KEY=
PAYMENTS_SANDBOX_WEBHOOK_SECRET=
PAYMENTS_LIVE_WEBHOOK_SECRET=
VITE_PAYMENTS_CLIENT_TOKEN=
```

Configure:

```text
/api/public/payments/webhook
```

Requirements:

- Verify signatures and timestamps.
- Isolate sandbox and live environments.
- Preserve transaction idempotency.
- Reconcile rent, credits, placement charges and self-assessment purchases.
- Keep landlord payout and funded-payment release gates server/database enforced.
- Never dual-write payment ledgers without a reconciliation protocol.

## 9. Adzuna

Set:

```text
ADZUNA_APP_ID=
ADZUNA_APP_KEY=
```

Implement:

- South African region configuration
- Quotas and pagination
- Stable deduplication
- Source attribution
- Listing freshness and expiry
- Listing-owned Apply links
- No generic Apply links
- Bedrock enrichment only after extraction

The server adapter is `src/server/job-sources/adzuna.server.ts`.

## 10. Google Maps

Set:

```text
GOOGLE_MAPS_API_KEY=
VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY=
VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_TRACKING_ID=
```

Enable only required APIs and restrict keys:

- Maps JavaScript API
- Geocoding API
- Browser referrer restrictions
- Server IP/application restrictions

Geocoding must not overwrite an existing on-site accreditation GPS pin.

## 11. Cron and application endpoints

Set:

```text
APP_BASE_URL=
APP_URL=
PUBLIC_SITE_URL=
CRON_SECRET=
PARTNER_ENQUIRY_TO=
BULK_RUN_SUMMARY_EMAIL=
```

Configure the scheduler only over HTTPS. Each cron endpoint must require
`CRON_SECRET` and reject missing or incorrect `x-cron-secret` values.

Expected jobs:

- allocations expire
- maintenance alerts
- maintenance digests
- maintenance reminders
- payment schedule release
- opportunity scraping
- Thrive alert escalation

## 12. Removed providers

Supabase is not part of the target architecture. It must not be added back as:

- authentication
- a PostgreSQL hosting provider
- a data API
- storage
- edge functions
- RLS or privileged database functions
- MCP or OAuth infrastructure

Lovable gateway integrations are transitional legacy dependencies and must be
removed after AWS, Clerk and direct provider replacements are complete.

## 13. Provider completion gate

A provider is not complete until:

- its credentials are stored outside source control
- browser code contains no secret
- missing configuration fails explicitly
- network calls have timeout and retry boundaries
- webhooks verify signatures
- webhook replay is safe
- provider failures are observable
- the data-plane authorization remains enforced
- a focused positive and negative test passes

## 14. Amazon Cognito (available auth provider)

Cognito is an alternative to Clerk, selected with `AUTH_PROVIDER=cognito`.
Set `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID` and `AWS_REGION` (the EU region
that holds the user pool). The pool and client IDs are public identifiers; there
is no Cognito secret in the server verifier. Server code calls
`authenticateRequest` / `requirePrincipal` (`src/server/auth/authenticate.server.ts`)
and does not care which provider is active.

Status: token verification is implemented and unit tested with synthetic keys.
No user pool exists yet, and sign-in screens, password reset, MFA, invitations
and user import are not built. Cognito groups are exposed as `roles`, but every
mutation must still check role, ownership and building scope in trusted server
code. If `AUTH_PROVIDER` names a provider that is not fully configured, requests
fail instead of falling back to the other one.

RDS connections use TLS by default for non-local hosts; use `DATABASE_SSL=verify`
with `DATABASE_SSL_CA` (the RDS CA bundle) to also verify the certificate.
