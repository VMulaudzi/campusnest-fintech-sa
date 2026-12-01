/**
 * Security regression test — trigger functions and privileged routines must
 * not be callable through the Data API.
 *
 * Guards the fixes for:
 *   - SUPA_anon_security_definer_function_executable
 *   - SUPA_authenticated_security_definer_function_executable
 *
 * Every trigger function in the public schema is invoked over PostgREST as an
 * anonymous visitor AND as a signed-in student; both must be rejected. The
 * same is asserted for internal privileged routines (notification fan-out,
 * audit writers, cron jobs). Token-gated provider routines are deliberately
 * anon-callable, so they are probed with a bogus token to prove they refuse
 * to leak data instead of being unreachable.
 *
 * Run with:  bun run test:definer-function-privileges
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_ANON_KEY!;

if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
  throw new Error("Missing backend env vars (URL / service role / publishable key)");
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Result = { name: string; pass: boolean; detail: string };
const results: Result[] = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
}

const stamp = Date.now();
const cleanup: Array<() => Promise<unknown>> = [];

function anonClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Trigger functions — never callable by an API role, whatever the arguments. */
const TRIGGER_FUNCTIONS = [
  "alert_on_denied_access",
  "handle_new_user",
  "set_notification_branding_updated_at",
  "set_updated_at",
  "tg_accred_app_audit",
  "tg_accred_app_notify",
  "tg_accred_doc_audit",
  "tg_accred_inspection_audit",
  "tg_accred_remediation_notify",
  "tg_accred_score_audit",
  "tg_admin_invitation_audit",
  "tg_allocation_audit",
  "tg_allocation_notify",
  "tg_allocation_status_stamp",
  "tg_allocation_sync_application",
  "tg_application_notify",
  "tg_application_status_audit",
  "tg_application_status_guard",
  "tg_attach_scorecard_before_insert",
  "tg_coach_health_check_alert",
  "tg_compute_accreditation_fee",
  "tg_evt_permission_change",
  "tg_evt_permission_drop",
  "tg_log_role_change",
  "tg_maintenance_finance_sync",
  "tg_maintenance_notify",
  "tg_maintenance_request_audit",
  "tg_message_event_rollup",
  "tg_pay_release_landlord_gate",
  "tg_pay_release_controls",
  "tg_pay_authorization_insert_guard",
  "tg_accreditation_decision_from_scorecard",
  "tg_message_log_seed_event",
  "tg_nexus_draft_audit",
  "tg_nexus_source_audit",
  "tg_partner_verification_notify",
  "tg_partner_verification_stamp",
  "tg_prevent_double_booking",
  "tg_recompute_score",
  "tg_resident_message_notify",
  "tg_seed_scores_after_insert",
  "tg_set_updated_at",
  "tg_verification_item_to_maintenance",
  "update_updated_at_column",
];

/** Internal privileged routines — service-role / trigger use only. */
const PRIVILEGED_FUNCTIONS: Array<{ name: string; args: Record<string, unknown> }> = [
  { name: "_notify_users", args: {} },
  { name: "_record_permission_change", args: {} },
  { name: "_student_user_id", args: {} },
  { name: "record_suspicious_request", args: {} },
  { name: "compute_accreditation_score", args: {} },
  { name: "generate_monthly_invoices", args: {} },
  { name: "send_invoice_reminders", args: {} },
  { name: "expire_lapsed_allocations", args: {} },
  { name: "_landlord_payout_blockers", args: { _accommodation_id: null, _merchant_id: null } },
  { name: "accreditation_decision_reasons", args: { _application_id: "00000000-0000-0000-0000-000000000000" } },
];

/** Token-gated provider routines: reachable, but must refuse a bogus token. */
const TOKEN_FUNCTIONS = [
  "provider_get_maintenance_request",
  "provider_acknowledge_maintenance_request",
  "provider_update_maintenance_status",
  "provider_complete_maintenance_request",
  "provider_add_maintenance_photos",
];

async function makeStudent() {
  const email = `fnpriv-student-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "FnPriv Student" },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));

  await admin.from("user_roles").delete().eq("user_id", userId);
  await admin.from("user_roles").insert({ user_id: userId, role: "student" });

  const client = anonClient();
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw new Error(`student sign-in failed: ${sErr.message}`);
  return client;
}

/** Rejected = PostgREST refused the call (missing/undefined function or denied). */
async function isRejected(client: SupabaseClient, fn: string, args: Record<string, unknown>) {
  const { error } = await client.rpc(fn as never, args as never);
  return !!error;
}

async function main() {
  const anon = anonClient();
  const student = await makeStudent();

  const anonTriggerLeaks: string[] = [];
  const authTriggerLeaks: string[] = [];
  for (const fn of TRIGGER_FUNCTIONS) {
    if (!(await isRejected(anon, fn, {}))) anonTriggerLeaks.push(fn);
    if (!(await isRejected(student, fn, {}))) authTriggerLeaks.push(fn);
  }
  check(
    `no trigger function is callable by anon (${TRIGGER_FUNCTIONS.length} probed)`,
    anonTriggerLeaks.length === 0,
    anonTriggerLeaks.join(", "),
  );
  check(
    `no trigger function is callable by an authenticated user (${TRIGGER_FUNCTIONS.length} probed)`,
    authTriggerLeaks.length === 0,
    authTriggerLeaks.join(", "),
  );

  const anonPrivLeaks: string[] = [];
  const authPrivLeaks: string[] = [];
  for (const { name, args } of PRIVILEGED_FUNCTIONS) {
    if (!(await isRejected(anon, name, args))) anonPrivLeaks.push(name);
    if (!(await isRejected(student, name, args))) authPrivLeaks.push(name);
  }
  check(
    "internal privileged routines are not callable by anon",
    anonPrivLeaks.length === 0,
    anonPrivLeaks.join(", "),
  );
  check(
    "internal privileged routines are not callable by an authenticated user",
    authPrivLeaks.length === 0,
    authPrivLeaks.join(", "),
  );

  // Token-gated provider routines must not leak on a bogus token.
  const bogus = `bogus-${crypto.randomUUID()}`;
  const leaked: string[] = [];
  for (const fn of TOKEN_FUNCTIONS) {
    const { data, error } = await anon.rpc(fn as never, { p_token: bogus } as never);
    const returnedRows = Array.isArray(data) ? data.length > 0 : !!data;
    if (!error && returnedRows) leaked.push(fn);
  }
  check(
    "token-gated provider routines reject an invalid job token",
    leaked.length === 0,
    leaked.join(", "),
  );

  // Role escalation guard: a student cannot grant themselves a role.
  const { data: me } = await student.auth.getUser();
  const { error: escErr } = await student
    .from("user_roles")
    .insert({ user_id: me.user!.id, role: "super_admin" });
  check("authenticated user cannot self-grant a role", !!escErr, "insert succeeded");
}

main()
  .catch((err) => {
    check("suite ran without unexpected errors", false, err instanceof Error ? err.message : String(err));
  })
  .finally(async () => {
    for (const fn of cleanup.reverse()) {
      try {
        await fn();
      } catch {
        /* best effort */
      }
    }
    const failed = results.filter((r) => !r.pass);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    if (failed.length) {
      console.log(`Failed: ${failed.map((f) => f.name).join(", ")}`);
      process.exit(1);
    }
  });
