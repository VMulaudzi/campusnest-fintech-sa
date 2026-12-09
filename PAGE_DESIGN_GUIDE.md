# PAGE_DESIGN_GUIDE.md — every web page, what it contains, what it does

Built 2026-12-09 by scanning all 229 route files in `src/routes/`. Purpose: a
complete design brief so a design agent can re-skin or redesign any page
without reading code.

**Route notation:** file `portal.housing.apply.tsx` = URL `/portal/housing/apply`;
`$id` = dynamic segment (`/portal/housing/applications/:id`).

---

## 0. Shared design system (applies to every page)

- **UI kit:** shadcn-style components in `src/components/ui/` — Card (header /
  title / description / content), Table, Tabs, Dialog, Badge, Button, Input,
  Select, Skeleton. Icons: lucide-react throughout.
- **Layout shells:** `__root.tsx` (site header + footer, title "Grow-Link —
  Student housing, bursaries & operations"), `admin/route.tsx` (admin sidebar
  shell), `portal.tsx` (student portal shell with area gating + Sign out),
  `staff.tsx`, `living.tsx` (marketing sub-layout).
- **Patterns to preserve:** StatCard rows (icon + label + value, tone-coloured:
  emerald/red/amber — see `admin/accreditation/index.tsx`), filter bar above
  tables, modal wizards numbered "1 · / 2 · / 3 ·" steps, status badges,
  empty-states with a CTA button, photo capture via StampedCameraButton
  (camera + GPS stamp — never a plain file picker for photos), print-ready
  receipt/report pages.
- **Living style guide page:** `/admin/design-tokens` — core palette, status
  colours, typography & shape, violet action states for insight pages,
  button/links/chart examples. Use it as the source of truth for tokens
  (tokens also in `src/styles/global.css`).

---

## A. Public marketing pages

- **/** (`index.tsx`, 327L) — Home: hero, 5 heading sections presenting the
  Grow-Link ecosystem (Living + Pay + Nexus + Thrive), audience CTAs.
- **/about** — static company page.
- **/pay** (353L) — Grow-Link Pay product: hero + 5 sections; secure funding
  pitch, how it works, trust signals, CTA.
- **/thrive** (196L) — Thrive product: student success/retention pitch, 5
  sections, CTA.
- **/nexus** (179L) — Nexus product: bursaries, internships, learnerships,
  jobs board pitch, 4 sections.
- **/solutions** (144L) — G-Solutions overview (institutional offering).
- **/funders** (90L) — For funders: value prop + CTA.
- **/contact** (97L) — Contact & demo request form.
- **/demo** (154L) — Interactive demo explainer, 4 sections.
- **/living** (`living.tsx`) — Living sub-layout; children below.
  - **/living** (`living.index.tsx`, 135L) — Managed student accommodation
    landing: hero + 2 sections, CTA to search.
  - **/living/find** (181L) — Accommodation search near campus: filters
    (campus/price/type) + results list.
  - **/living/residences** (330L) — Browse accredited residences: filterable
    card grid with accreditation badges.
  - **/living/residences/:id** (286L) — Residence detail: gallery, 6 sections
    (rooms, pricing, accreditation status, amenities), apply CTA.
  - **/living/list-your-property** (245L) — Provider application form, 4
    sections ("Provider application" dialog), submit CTA.
  - **/living/partners** (417L) — University partnerships: accredited housing
    directory, 6 sections, stats.
- **/opportunities** (402L) — Public opportunity board: filter + listing
  cards; detail page **/opportunities/:id** (209L) with "Opportunity
  unavailable" fallback state.
- **/commercial-presentation** (398L) — Print-ready slide deck, 10 sections,
  URL-driven slide state, fullscreen "Present" + prev/next controls, slide
  menu.
- **/privacy-policy**, **/terms-of-use** — static legal pages.
- **/sitemap.xml** — generated sitemap.
- **/mcp** — auto-generated MCP endpoint (not designed).
- **/.lovable/oauth/consent** (185L) — OAuth consent screen: "Connect
  {clientName} to your account", sign-in gate, Authorize/Decide buttons.

## B. Auth, onboarding & account

- **/auth** (402L) — Admin/staff sign-in: "Sign in to Grow-Link" card +
  "Two-step verification" step; role-redirect after login.
- **/alumni-office-auth** (146L) — Graduate & Alumni Office sign-in variant.
- **/university-auth** (130L) — University portal sign-in variant.
- **/signup** — thin redirect into onboarding.
- **/reset-password** (211L) — Reset flow: request → "Password updated"
  confirmation state.
- **/change-password** (136L) — "Choose your own password" form.
- **/security** (283L) — Security settings: two-factor toggle ("begin"/
  "turnOff"), list of other active protections.
- **/settings/preferences** (290L) — Preference editor, 6 sections:
  dashboard starting point, institution & campus, navigation history,
  staying-in-touch toggles.
- **/onboarding** (`onboarding/route.tsx` + `/onboarding/$step`) —
  multi-step account setup wizard, step-based navigation.
- **/start** (451L) — Post-login landing: "Your Grow-Link home — pick your
  next action", action cards by role.
- **/r/:code** (52L) — Invitation link: "Join Grow-Link — invitation link",
  accept CTA.

## C. Token / capability pages (no login, link-based)

- **/pay/confirm/:token** (126L) — "Confirm a Grow-Link Pay payment":
  payment authorization summary + confirm/decline.
- **/complete/:token** (749L) — Contractor job completion: job details,
  "Job progress" tracker, "Update this job" form, accept job, upload
  invoice/quote (file picker), 14 sections — the richest token page.
- **/download** (126L) + **/download-bridge** (125L) — "Download your file":
  client-side file save flow (IndexedDB blob store) with bridge fallback.
- **/fund** — thin alias/redirect.
- **/verification** (353L) — Partner verification: organization summary,
  "Supporting verification documents" upload, status states including
  "Nothing further to do right now".

## D. Student portal (`/portal/...`, shell `portal.tsx`)

Shell: area-based nav (Housing, Pay, Nexus, Thrive…), "Sign in to apply"
gate for anonymous users, Sign out.

- **/portal/home** (117L) — "My residence": quick status cards for the
  student's residence life.
- **/portal/dashboard** (219L) — "My progress": 8 heading sections, progress
  indicators across housing/funding/academics.
- **/portal/housing** (291L) — "My housing" hub, 10 sections: application
  status, room, lease, rent shortcuts.
  - **/portal/housing/apply** (1174L) — The big application wizard, 10
    sections: Your identity, Where you study (listed institution or
    "My institution isn't listed"), Your studies, How your accommodation is
    funded, Next of kin, Anything else, Supporting documents (optional) —
    longest student form.
  - **/portal/housing/applications/:id** (408L) — Application tracking:
    "Where your application is" status timeline, "What happens next",
    "Your documents" (upload/view), unsuccessful state.
  - **/portal/housing/tenancy** (241L) — "My tenancy": rent due dates,
    payment history, 10 sections.
  - **/portal/housing/rent** (215L) — "Pay my rent": invoices table +
    payment history, pay CTA.
- **/portal/maintenance** (1012L) — Maintenance requests: "New maintenance
  request" form (category, area, description, photos via stamped camera),
  request list with status badges, refetch.
- **/portal/lease** (253L) — Lease & house rules: document list, "Accept
  {doc.title}" dialog, file viewer.
- **/portal/cleaning** (277L) — Cleaning: rate/report a missed clean dialog,
  "My cleaning feedback" history, "Earlier room messages" feed.
- **/portal/transport** (65L) — Bus schedule: simple timetable view.
- **/portal/safety** (264L) — Emergency button: big Siren CTA, GPS pin,
  "My alerts" list with cancel; icons ShieldAlert/Phone/MapPin.
- **/portal/internet** (214L) — Wi-Fi speed: run test, results with badges,
  "Your past tests" history, "No room linked yet" empty state.
- **/portal/reports** (334L) — Verification reports: preview + "Acknowledge
  {type} report" dialog.
- **/portal/bursary** (413L) — "My bursary": funding breakdown, "Monthly
  disbursement request" form + history, payment history, "No bursary profile
  linked" empty state.
- **/portal/funding** (325L) — "My funding" (Grow-Link Pay): balances,
  allowances, 9 sections.
- **/portal/pay** (603L) — Payment wallet: "My payments" list, "Authorize a
  payment" request dialog, "Approve {amount}" confirmation, 11 sections.
- **/portal/consent** (82L) — Privacy consent interstitial.
- **/portal/privacy** (262L) — My privacy: consents toggle list, "My ID
  document" (view/remove), "Ask about my information" request form.
- **/portal/assistant** (327L) — AI Housing Officer: chat, "Voice call"
  card with mute toggle, "Saved conversations" list.
- **/portal/thrive** (499L) — Quarterly check-in: "Your support programme",
  "Quarterly check-in" form dialog, "Check-in history".
- **/portal/nexus** (752L) — Nexus hub: matched opportunities (run match
  compute), filters, 9 sections.
  - **/portal/nexus/profile** (540L) — Profile picker: CV (PDF) upload
    "Used to match you to opportunities", discipline/field choices, nav to
    sub-tools.
  - **/portal/nexus/coach** (439L) — Career & Academic Coach chat (suggestion
    chips via `setText`).
  - **/portal/nexus/study-plan** (458L) — Study Plan Generator: "1. Your
    week", "2. Exams & deadlines", generated "Your week of {weekStart}",
    "Saved plans".
  - **/portal/nexus/academic-goals** (941L) — Goals tracker: "My subjects",
    goal editor, "Log a check-in", "At-risk follow-up".
  - **/portal/nexus/assignment-help** (393L) — Assignment Help: paste brief →
    "What the task is asking", "Suggested outline".
  - **/portal/nexus/linkedin** (433L) — LinkedIn profile builder: Step 1
    account setup, Step 2 details, generate + save profile URL.
  - **/portal/nexus/alumni** (1207L) — Alumni network: directory, "Ask
    {name} for mentoring" dialog, "Students asking for mentoring"
    accept/decline, "Join the alumni network" (graduate self-registration).
  - **/portal/nexus/gap-funding** (238L) — Gap funding requests: "New
    request" form + status list.

## E. Staff portal (Grow-Link internal staff)

- **/staff** (226L) — Shell: "Staff portal", nav, Sign out.
- **/staff** (`staff.index.tsx`, 161L) — Approvals queue by university batch.
- **/staff/batches/:batchId** (356L) — Review funded students: select rows →
  approve/reject selected.
- **/staff/payments** (424L) — Payments: "Schedule a month" dialog, refresh.

## F. Provider, contractor & partner portals

- **/admin/provider-dashboard** (1587L, 15 sections) — Residence (provider)
  dashboard, scoped to one building via `?b=`: Rooms & occupancy, Room
  allocations, Maintenance, Rent invoices, Resident communication, Intake &
  exit asset verifications, Bulk uploads, Students assigned, Bursaries &
  payouts, Insights, Messages, Your building portals; tabs include
  Approvals/Invoices & payments/Assets. The largest admin page.
- **/providers/portal** (322L) — Contractor portal: "Directory listing",
  "My reviews", "No provider listing yet" empty state.
- **/providers/register** (190L) — Service provider application form: "Your
  details" sections, submit.
- **/campus-repairs** (766L) — University staff campus repairs: "Report a
  repair" form, job list, "Close job: {title}" dialog, staff-only banner.
- **/partner-portal** (368L) — University partner portal (pending-opportunity
  submission): list + create/edit dialog (`setEditing("new")`).
- **/admin/university-portal** (1541L, 14 sections) — University staff view:
  Student housing applications (approve/reject/waitlist with notes dialog,
  document open), Pending applications, Approved residences, Residences
  linked to your university, People with access, Institution, Grow-Link
  Nexus overview, Opportunity applications, Gap funding requests.
- **/admin/alumni-office** (515L) — Graduate & Alumni Office, tabs: Graduates,
  Mentor matching, Alumni job posts, Events & news, Messages, Office team,
  Quick actions; "Where graduates are" summary.
- **/admin/reseller-dashboard** (736L) — Reseller portal: KPI props, My
  buildings, Building applications you submitted + "Submit a new building
  application" dialog, Students placed, Commission ledger, Commission by
  month, Payments received, Rewards ledger; tabs Applications/Commissions/
  Monthly commissions/Payments received.

## G. Admin — dashboards, analytics & insights

- **/admin** (`admin/index.tsx`) + **/admin/dashboard** (337L) — Main admin
  dashboard tiles.
- **/admin/action-centre** (308L, 7 sections) — Prioritised action queue.
- **/admin/accommodation-insights** (186L) — AI accommodation insight:
  "Scope & prompt" + "Report" output, generate button.
- **/admin/application-funnel** (319L) — Application funnel by campus &
  residence: stat values per stage.
- **/admin/platform-analytics** (489L, 9 sections) — Registrations over
  time, Sessions & page views, Most visited pages, Users by role, Devices,
  How often students come back, Accommodation apply funnel; tabs
  Growth/Engagement/Audience profile/Opportunity funnel; CSV/PDF export.
- **/admin/site-visitors** (233L) — "Visits per day" chart.
- **/admin/residence-map** (345L) — Residence map: "Map" + occupancy,
  maintenance, internet status per residence.
- **/admin/internet-performance** (—) — Wi-Fi performance: totals (tests,
  buildings, median download, buildings below fair), "Download and upload
  over time" trend, "Per building", "Each WiFi network and access point",
  "Targets & alerts", "Alerts log"; tabs Trends/Per building/History &
  reports/Run a test.
- **/admin/revenue** (663L, 8 sections) — Money tabs: Dashboard, Earnings
  simulator ("Assumptions for one month" → "Estimated outcome"), Payout
  statements ("Month by month", "Placement fees by institution"),
  Reconciliation ("Invoices to check", "Money against the records").
- **/admin/noi** (608L, 9 sections) — Building net operating income:
  "Income vs operating expenses", "NOI and operating expense ratio", "Top
  expense categories", "Which calendar months cost the most", "12-month
  projection", "Year on year performance", "Capture income or expense" form,
  "Captured income & expense entries" (delete per row); tabs Income/Expense/
  Entries/Forecast/Budget vs actual/Costly months.
- **/admin/pricing** (459L) — "How Grow-Link earns" + price table with
  New/Edit price dialog.
- **/admin/hub** — "Current pricing" hub variant.
- **/admin/reports** (257L) + **/admin/report-history** (343L) — Report
  templates + delivery history ("Runs recorded", "Emails delivered/failed").
- **/admin/export-templates** — Template manager (rename/delete dialogs).
- **/admin/pdf-logs** (266L) — PDF generation logs: "Events recorded",
  "Failures", "Assets without photos", "Users involved".

## H. Admin — applications, accommodation & people placement

- **/admin/applications** (1397L) — Applications: student detail dialog
  ("Status history"), "Move to {status}" actions (under_review/approved),
  "Approve & allocate", bulk approve/reject/waitlist, "Open" document links.
- **/admin/approvals** (211L) — Approval queue, 5 sections.
- **/admin/allocations** (284L) — Room allocations table + "End lease"
  confirm dialog with reason.
- **/admin/allocation-conflicts** (238L) — Placement conflicts: resolve
  actions, "Resolved ({n})" collapsed list.
- **/admin/accommodations** (310L) + **/admin/accommodations/:id** (576L) —
  Building list + Building detail ("Overview" tab; rooms, photos, location).
- **/admin/rooms** (43L) + **/admin/rooms/:roomId** (212L) — Rooms list and
  Room detail.
- **/admin/campuses** (56L) + **/admin/universities** (57L) +
  **/admin/universities/:id** (405L) — Campuses and university CRUD +
  university detail.
- **/admin/students** (276L) — "Resident students": table + "Add student"
  dialog.
- **/admin/student-linking** (208L) — "Link & add students": "Add a student
  and place them in a room", "Link an applicant to an existing student
  record", "Let students link themselves" explainer.
- **/admin/student-onboarding** (181L) — "The onboarding steps" + "Latest
  applications".
- **/admin/student-preview** (59L) — "Student view preview" impersonation.
- **/admin/building-access** (503L) — "Grant building access" wizard: "1 ·
  Choose an account", "2 · Choose buildings", multi-select.
- **/admin/data-grants** (307L) — University & funder data access wizard:
  "1 · Choose an institution", "2 · Choose residences".
- **/admin/bulk-import** (1549L) — Bulk upload hub: "Bulk upload rooms" +
  tabs All-in-one/Applications/Approvals/Asset allocations, bulk
  approve/reject/review actions, "downloadTemplate(kind)".
- **/admin/bulk-accounts** (672L) — Bulk sign-in account creation
  (students/providers runs).
- **/admin/bulk-run-history** (387L) — Run history: select run, export rows,
  refetch.
- **/admin/bulk-verification** (276L) — Asset verification wizard: "1 ·
  Choose building and type", "2 · Select students ({n} outstanding)".
- **/admin/assets** (67L) — Asset verifications list.

## I. Admin — maintenance, cleaning, safety & comms

- **/admin/maintenance** (751L) — Maintenance jobs: "Job progress" tracker,
  assignment + status flows.
- **/admin/maintenance-insights** (540L) — AI demand insights: "Run an
  analysis", "Demand read-out & forecast"; tabs Buildings/Rooms/Common
  areas/Items/Services/Trend.
- **/admin/cleaning** (654L, 8 sections) — Residence cleaning: "Cleaning
  schedule" editor (add/edit/remove areas, "Record clean — {area}"), "Note
  an untidy room", "Room messages sent", "Last 30 days" history.
- **/admin/transport** (356L) — Bus schedules: "Save and announce", "Appoint
  as rep", toggle/remove routes.
- **/admin/emergency-alerts** (489L) + **/admin/security-alerts** (360L) —
  Emergency alert console: active alerts, "History", "Security company
  (U-Alert)", "Security desk number".
- **/admin/security-companies** (315L) — U-Alert companies: "Add a security
  company" form + list.
- **/admin/whatsapp** (380L) — WhatsApp: "Conversations" list, "Start a
  WhatsApp chat", "Buy WhatsApp credits".
- **/admin/notifications.index** (422L) + **/admin/notifications.preferences**
  (134L) — Notification log + per-category preferences.
- **/admin/notification-branding** (348L) — Email/SMS "Templates" editor with
  brand draft save.

## J. Admin — accreditation & quality

- **/admin/accreditation** (375L) — Applications list: StatCards (Accredited
  etc.), "New accreditation application" dialog, "Delete accreditation for
  {name}?" confirm.
- **/admin/accreditation/:id** (878L) — Accreditation detail: checklist
  table ("Code" column), evidence upload, "New inspection", student-count
  save, "Can't submit yet — {n} checklist item(s)" blocker list with "Go to
  first" deep-links, "Open checklist".
- **/admin/accreditation/reports** (37L) — Results & reports (accredited,
  conditional, rejected) — thin wrapper over report component.
- **/admin/scorecards** (576L) — "Scoring rubric": "New scoring rubric",
  "Inspection checklist" builder.
- **/admin/self-accreditation** (558L, 8 sections) — Self-assessment:
  "Readiness score", "What you are assessed on" sections, save + pay CTA.
- **/admin/photo-check** (103L) — "Check a Photo ID — location, time and
  device" lookup.
- **/admin/photo-audit** (261L) — Residence photo access log.
- **/admin/housing-audit** — Housing audit trigger + refetch.

## K. Admin — Grow-Link Pay

- **/admin/growlink-pay** — Pay hub: "Funder-directed release", "Load a
  student balance", "Loaded balances", "Payment instructions", "Wallet
  controls", "Reject payment" + "Release {amount}" dialogs; tabs Load
  balances/Loaded balances/Payment plans/Merchants/Payment instructions/
  Notification settings.
- **/admin/pay-overview** (365L) — Funding overview KPIs + filters.
- **/admin/pay-batches** (885L) — Monthly funding batches: "Open a funding
  month", "Pre-load check", "Funded students" list, "Add one funded
  student", "Lines that need correcting", "Send the batch back" (reject),
  "Activity" feed.
- **/admin/pay-bulk-upload** (530L) — Funded student bulk upload wizard: "1
  · Choose the run", "2 · Upload the spreadsheet", "4 · Applied".
- **/admin/pay-funding** (599L) — "Funder allowances & student loading" per
  period: "Funded students for {period}" table.
- **/admin/pay-load-student** (735L) — "Load a student" wizard: "Who is
  being funded", "Categories", "Bank account (optional)", "Check result",
  "Funded list" tab.
- **/admin/pay-student-funding** (690L) — "Student funding profiles": list +
  "{student} — funding" editor dialog, "Add a funded student".
- **/admin/pay-funding-audit** (397L) — Funded student audit: filters +
  "Funded students" table.
- **/admin/pay-categories** (457L) — Funding categories CRUD dialog.
- **/admin/pay-fees** (360L) — Fee rules: "New fee rule" + list.
- **/admin/pay-payments** (408L) — "Student payment release": tabs
  Payments/Exceptions ({n})/Bank verification.
- **/admin/payout-approvals** (463L) — Payout approvals: pending + "Decided
  payouts", "Per-escrow approval rules" tab.
- **/admin/pay-approval-audit** (243L) — "Payment approval history" log.
- **/admin/pay-statements** (403L) — "Payment statements & reconciliation";
  "Escrow programme accounts".
- **/admin/pay-bank-accounts** (397L) — Bank accounts: totals (missing
  accounts), editor dialog, tabs Escrow accounts/Merchants.
- **/admin/pay-bank-partner** (406L) — Banking partner connection: KPIs
  (pending releases, settled this month), "Add/Edit banking partner",
  Partners list.
- **/admin/pay-merchants** (37L) + **/admin/pay-merchants-upload** (280L) —
  Merchants list + upload wizard: "1 · Upload the merchants spreadsheet",
  "2 · Review", "3 · Imported".
- **/admin/bursaries** (141L) — Bursary disbursements: Residents/Non-
  residents tabs, "openMonth", "pushToBatch", "decision" actions,
  "Funding data trace" dialog.
- **/admin/disbursements** (116L) + **/admin/disbursement-requests** (262L)
  — Disbursement authorizations: review dialog with approve/reject action.
- **/admin/payment-requests** (945L) — Payment requests: "All requests",
  "New payment request" dialog, "Service provider invoices & quotes",
  document open.
- **/admin/payments** (366L) — Payment records: "All records", "Re-trigger
  assessment unlock" action.
- **/admin/escrow-accounts** — Escrow accounts: Accounts/Approval queue/
  History/Notifications tabs, New/Edit dialog, Suspend confirm, decide
  action.
- **/admin/escrow-programmes** — Programmes + "Recent movements".
- **/admin/escrow-reconciliation** — Reconciliation: "Report period and
  filters", tabs By institution/By student/Line detail.
- **/admin/reconciliation** (274L) — Income vs expenditure: "Matched
  income", "Flagged expenditure", "Open flags"; filters All/Institutions/
  Students.
- **/admin/ledger** — Ledger entries table.
- **/admin/funded-lists** — "Compare applicants with funded lists": upload
  funded list, "Applicant check (residences)" vs "Funded list (universities
  & funders)" tabs, accept/remove reviews.
- **/admin/funder-dashboard** — Funder view: "Disbursement against
  commitment", "Bursaries by disbursement progress", "Approved
  opportunities awaiting payout".
- **/admin/funders** — Funder accounts list.

## L. Admin — Grow-Link Nexus

- **/admin/nexus** (112L) — Nexus hub: "Manage opportunities", "Gap funding
  requests" links + stats.
- **/admin/nexus/opportunities** (96L) — Opportunities table.
- **/admin/nexus/sources** (452L) — "Scrape sources": source CRUD + "Recent
  scrape runs".
- **/admin/nexus/gap-funding** (178L) — Gap funding requests review.
- **/admin/opportunity-analytics** (417L) — "Per-listing funnel" + aggregate
  analytics, 6 sections.
- **/admin/coach-messages** (256L) — Coach messages debugger: select message
  detail dialog.
- **/admin/coach-errors** (211L) — Career Coach error log.
- **/admin/enquiries** (341L) — Partner enquiries: "All enquiries" table +
  detail.

## M. Admin — Grow-Link Thrive

- **/admin/thrive** (258L) — Programme overview: "Programme purpose", "Key
  performance indicators", "Quarterly student success cycle", "Student risk
  categories", "Value proposition", programme cards.
- **/admin/support-programme** (1075L, 11 sections) — Student success
  programme: "Enrol a student", "Programme roster", "Support plan" editor,
  "Indicators", "Improvement plan", "Prognosis history", "Quarterly
  visits", "Student check-ins"; AI action button; tabs History/Prognosis.
- **/admin/thrive-alerts** (869L) — Risk alerts advisor workflow: tabs
  Open/Overdue/All/Closed/Notifications, "logFollowup", student detail
  dialog.
- **/admin/thrive-advisors** (786L) — "Advisor SLA scorecard", "Advisor
  workload", "Risk band mix by month", "Reporting window"; tabs Advisor
  workload/Trends.
- **/admin/thrive-reports** (725L) — "Thrive monthly sponsor reports":
  "Reporting period", "What sponsors see", CSV/PDF export per scope.
- **/admin/thrive-roi** (638L) — ROI: "Risk mix", "Cost efficiency" + 9
  sections of outcome stats.

## N. Admin — users, ops, security & settings

- **/admin/users** (370L) — "Users & roles": "All users ({n})" table +
  grant-by-email action.
- **/admin/role-matrix** (138L) — "Pages and roles" access matrix.
- **/admin/access-check** (196L) — "Data access check": "Institutions list".
- **/admin/audit-log** (184L) — Access audit log table.
- **/admin/suspicious-activity** (254L) — Suspicious request alerts.
- **/admin/privacy-requests** (202L) — "Privacy requests & ID access": tabs
  Privacy requests/Student ID documents/ID access log; status actions
  in_progress/completed/declined.
- **/admin/onboarding** (457L) — Admin onboarding wizard: step nav, Skip,
  Back.
- **/admin/design-tokens** (449L) — The living style guide (see section 0).
- **/admin/provider-applications** (161L) +
  **/admin/service-provider-applications** (309L) — Provider onboarding:
  tabs Waiting/Approved/Declined + "How onboarding works" explainer.
- **/admin/providers** (138L) + **/admin/provider-invoices** (232L) —
  Service provider directory + invoice review.
- **/admin/provider-links** (438L) — Provider↔building links: unlink reasons
  recorded, empty/error states.
- **/admin/provider-team** (353L) — Residence team & access: "You are part
  of a residence team", invite member.
- **/admin/provider-team-checks** (133L) — Provider access checklist + audit
  run.
- **/admin/partner-verifications** (123L) — Partner verification queue.
- **/admin/resellers** (411L) — Reseller accounts: "Create a reseller
  account" dialog, "Commission payouts" section.
- **/admin/reseller-onboarding** (307L) + **/admin/reseller-payouts** (502L,
  11 sections) — Reseller onboarding wizard + payout management.
- **/admin/feature-flags / api-keys / settings** — not present in routes; any
  such panels live inside users/settings pages.

## P. API & infra routes (no UI design needed)

- **/api/health** — health check. **/api/public/speedtest** — public speed
  test sink.
- **Cron:** `/api/public/cron/{allocations-expire, maintenance-alerts,
  maintenance-digest, maintenance-reminders, pay-schedule-release,
  scrape-opportunities, thrive-alert-escalation}` — scheduled jobs (secret
  header).
- **Webhooks:** `/api/public/payments/webhook` (Paddle),
  `/api/public/webhooks/{whatsapp-inbound, message-status, report-email}`.

---

## Prompt template for your design agent

> Redesign the page **{route}** ({title}). Keep every existing feature:
> {sections from this guide}. Layout should be {single column | split | tabs}
> with {tables | cards | wizard steps}. Use the shared system: shadcn-style
> Cards/Tabs/Dialogs/Badges/Tables, lucide icons, StatCard rows with tone
> colours, numbered wizard steps ("1 ·", "2 ·"), status badges, empty states
> with a CTA. Tokens come from `/admin/design-tokens` and
> `src/styles/global.css`. Mobile-responsive; photos only via the stamped
> camera component.

