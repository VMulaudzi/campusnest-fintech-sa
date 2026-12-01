/**
 * CI entry point for the database access-control (RLS / role permission) suite.
 *
 * Runs every Data-API-level security test in sequence against the configured
 * backend and fails the process if any suite fails, so a regression in RLS
 * policies, GRANTs or role checks blocks the change.
 *
 * Run with:  bun run test:rls
 *   bun run test:rls --only opportunities   # filter by substring
 */
const SUITES = [
  { name: "maintenance-rls", file: "tests/maintenance-rls.e2e.ts", about: "student/staff visibility + insert guards on maintenance requests" },
  { name: "opportunities-rls", file: "tests/opportunities-rls.e2e.ts", about: "who may create opportunity listings" },
  { name: "opportunities-read-visibility", file: "tests/opportunities-read-visibility.e2e.ts", about: "who may read published vs unpublished listings" },
  { name: "opportunities-update-rls", file: "tests/opportunities-update-rls.e2e.ts", about: "who may edit listings" },
  { name: "opportunities-delete-rls", file: "tests/opportunities-delete-rls.e2e.ts", about: "who may delete listings" },
  { name: "opportunities-delete-visibility", file: "tests/opportunities-delete-visibility.e2e.ts", about: "deleted listings disappear from every read path" },
  { name: "provider-residence-access", file: "tests/provider-residence-access.e2e.ts", about: "only the signed-in owning provider of an accredited residence can open its provider pages" },
  { name: "provider-pages-access", file: "tests/provider-pages-access.e2e.ts", about: "students and anonymous users cannot reach maintenance, provider referrals or provider payments" },
  { name: "provider-cross-residence", file: "tests/provider-cross-residence.e2e.ts", about: "an authenticated provider cannot read or write another residence's rooms, allocations or maintenance" },
  { name: "residence-photos-rls", file: "tests/residence-photos-rls.e2e.ts", about: "residence photos are only public while the residence is accredited" },
  { name: "definer-function-privileges", file: "tests/definer-function-privileges.e2e.ts", about: "trigger functions and privileged routines are not callable via the Data API" },
  { name: "rbac-scoping", file: "tests/rbac-scoping.e2e.ts", about: "room assets, accreditation records and institution links are scoped to the owning tenant" },
  { name: "cron-endpoint-auth", file: "tests/cron-endpoint-auth.e2e.ts", about: "scheduled cron endpoints fail closed and reject unauthenticated callers" },
  { name: "email-verification-guard", file: "tests/email-verification-guard.e2e.ts", about: "email confirmation bypass requires proof of the account password" },
  { name: "alumni-privacy", file: "tests/alumni-privacy.e2e.ts", about: "alumni records, mentors and job posts stay within each university" },
  { name: "alumni-office", file: "tests/alumni-office.e2e.ts", about: "alumni officers manage only their own institution's graduates, partners, messages and mentor suggestions" },
  { name: "nexus-student-privacy", file: "tests/nexus-student-privacy.e2e.ts", about: "students see only their own Nexus profile, matches and applications; employers see only real applicants" },
  { name: "emergency-alerts", file: "tests/emergency-alerts.e2e.ts", about: "only placed students raise emergency alerts; only the sender, that residence's team and Grow-Link staff see or respond" },
  { name: "landlord-payout-gate", file: "tests/landlord-payout-gate.e2e.ts", about: "no student payment is released to a landlord without verified bank, approved verification and documents, and a valid accreditation" },
  { name: "funded-payment-flows", file: "tests/funded-payment-flows.e2e.ts", about: "funded monthly (PIN + code) and full-year plans: escrow condition, approved escrow account, agent + finance sign-off by two people, no database shortcuts" },
  { name: "accreditation-create-access", file: "tests/accreditation-create-access.e2e.ts", about: "university staff and landlords start draft accreditations only for residences they serve or own" },
  { name: "accreditation-checklist-additions", file: "tests/accreditation-checklist-additions.e2e.ts", about: "universities add checklist items only for their own residences; standard certificates stay locked" },
  { name: "accreditation-decision-reasons", file: "tests/accreditation-decision-reasons.e2e.ts", about: "rejections and conditional accreditations follow the score card and list the checklist items behind them" },
  { name: "accreditation-requirements-access", file: "tests/accreditation-requirements-access.e2e.ts", about: "only accreditation teams and residence owners read checklist items; one university's additions stay private to it" },
  { name: "university-terms-privacy", file: "tests/university-terms-privacy.e2e.ts", about: "university fee share, billing and management fee are hidden from visitors, students and other universities" },
  { name: "university-departments", file: "tests/university-departments.e2e.ts", about: "university housing, finance, facilities and student-success staff each see only their own data" },
  { name: "campus-staff-reporting", file: "tests/campus-staff-reporting.e2e.ts", about: "staff report campus repairs and see only their own; only the allocated team closes a job, with a note, and the reporter and facilities manager get feedback" },
  { name: "opportunity-delete-audit", file: "tests/opportunity-delete-audit.e2e.ts", about: "deletion audit entries + who may read them" },
];

const REQUIRED_ENV = [
  ["SUPABASE_URL", "VITE_SUPABASE_URL"],
  ["SUPABASE_SERVICE_ROLE_KEY"],
  ["SUPABASE_PUBLISHABLE_KEY", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_SUPABASE_ANON_KEY"],
];

function assertEnv() {
  const missing = REQUIRED_ENV.filter((names) => !names.some((n) => process.env[n]));
  if (missing.length) {
    console.error(
      `Missing backend credentials. Set one of each:\n${missing.map((n) => `  - ${n.join(" | ")}`).join("\n")}`,
    );
    process.exit(1);
  }
}

async function main() {
  assertEnv();

  const onlyIdx = process.argv.indexOf("--only");
  const filter = onlyIdx > -1 ? process.argv[onlyIdx + 1] : undefined;
  const suites = filter ? SUITES.filter((s) => s.name.includes(filter)) : SUITES;

  if (!suites.length) {
    console.error(`No suites matched "${filter}". Available: ${SUITES.map((s) => s.name).join(", ")}`);
    process.exit(1);
  }

  const failures: string[] = [];
  const started = Date.now();

  for (const suite of suites) {
    console.log(`\n=== ${suite.name} — ${suite.about} ===`);
    const proc = Bun.spawn(["bun", "run", suite.file], {
      stdout: "inherit",
      stderr: "inherit",
      env: process.env,
    });
    const code = await proc.exited;
    if (code !== 0) failures.push(suite.name);
  }

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`\n──────── access-control suite ────────`);
  console.log(`${suites.length - failures.length}/${suites.length} suites passed in ${secs}s`);
  if (failures.length) {
    console.log(`Failed: ${failures.join(", ")}`);
    process.exit(1);
  }
}

main();
