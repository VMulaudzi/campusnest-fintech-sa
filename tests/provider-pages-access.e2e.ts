/**
 * End-to-end access test for the PROVIDER-side pages.
 *
 * Proves that students and anonymous visitors cannot reach any provider
 * operational data:
 *   - maintenance requests (admin/provider maintenance console)
 *   - service provider referrals (the provider directory used for assignment)
 *   - provider payments (rental invoices + invoice lines)
 *
 * Both reads and writes are checked, plus the tokenised provider completion
 * RPC, and a positive control that an operations manager CAN see the data.
 *
 * Run with:  bun run test:provider-pages-access
 *
 * All fixtures are created with the service role and removed at the end.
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

async function makeUser(label: string, role: string | null) {
  const email = `provpages-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `ProvPages ${label}` },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  if (role) {
    const { error: rErr } = await admin.from("user_roles").insert({ user_id: userId, role });
    if (rErr) throw rErr;
  }
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, email, password, client };
}

/** Reads that back the three provider pages under test. */
const reads = {
  maintenance: (c: SupabaseClient, id: string) =>
    c.from("maintenance_requests").select("id,title,status").eq("id", id),
  referrals: (c: SupabaseClient, id: string) =>
    c.from("service_providers").select("id,name,phone").eq("id", id),
  invoices: (c: SupabaseClient, id: string) =>
    c.from("invoices").select("id,amount,status").eq("id", id),
  invoiceLines: (c: SupabaseClient, id: string) =>
    c.from("invoice_lines").select("id,description").eq("invoice_id", id),
};

async function expectNoRows(
  label: string,
  who: string,
  run: () => Promise<{ data: unknown[] | null; error: { message: string } | null }>,
) {
  const { data, error } = await run();
  const rows = data?.length ?? 0;
  check(`${who} cannot read ${label}`, rows === 0, error?.message ?? `${rows} row(s) leaked`);
}

async function main() {
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const student = await makeUser("student", "student");
  const manager = await makeUser("manager", "manager");

  // ---------- fixtures ----------
  const { data: acc, error: accErr } = await admin
    .from("accommodations")
    .insert({ name: `ProvPages Residence ${stamp}`, accreditation_status: "accredited" })
    .select("id")
    .single();
  if (accErr) throw accErr;
  cleanup.push(() => admin.from("accommodations").delete().eq("id", acc.id));

  const { data: provider, error: provErr } = await admin
    .from("service_providers")
    .insert({
      name: `ProvPages Plumber ${stamp}`,
      trade: "plumbing",
      phone: "+27820000000",
      email: `plumber-${stamp}@grow-link-test.local`,
      is_active: true,
    })
    .select("id")
    .single();
  if (provErr) throw provErr;
  cleanup.push(() => admin.from("service_providers").delete().eq("id", provider.id));

  const { data: req, error: reqErr } = await admin
    .from("maintenance_requests")
    .insert({
      accommodation_id: acc.id,
      title: `ProvPages leak ${stamp}`,
      description: "Burst pipe in the kitchen",
      category: "plumbing",
      area_type: "common_area",
      common_area: "Kitchen",
      priority: "high",
      status: "assigned",
      reporter_role: "staff",
      reporter_name: "Ops desk",
      assigned_provider_id: provider.id,
    })
    .select("id, completion_token")
    .single();
  if (reqErr) throw reqErr;
  cleanup.push(() => admin.from("maintenance_requests").delete().eq("id", req.id));

  const { data: other, error: othErr } = await admin
    .from("students")
    .insert({
      first_name: "ProvPages",
      last_name: `Other ${stamp}`,
      email: `provpages-other-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (othErr) throw othErr;
  cleanup.push(() => admin.from("students").delete().eq("id", other.id));

  const { data: invoice, error: invErr } = await admin
    .from("invoices")
    .insert({
      student_id: other.id,
      period_month: "2026-07-01",
      issue_date: "2026-07-01",
      amount: 4500,
      amount_paid: 0,
      status: "issued",
    })
    .select("id")
    .single();
  if (invErr) throw invErr;
  cleanup.push(() => admin.from("invoices").delete().eq("id", invoice.id));

  const { data: line, error: lineErr } = await admin
    .from("invoice_lines")
    .insert({ invoice_id: invoice.id, description: "Monthly rent", quantity: 1, unit_amount: 4500 })
    .select("id")
    .single();
  if (lineErr) throw lineErr;
  cleanup.push(() => admin.from("invoice_lines").delete().eq("id", line.id));

  // ---------- anonymous visitors ----------
  await expectNoRows("maintenance requests", "anonymous visitor", () =>
    reads.maintenance(anon, req.id),
  );
  await expectNoRows("the service provider referral directory", "anonymous visitor", () =>
    reads.referrals(anon, provider.id),
  );
  await expectNoRows("provider payment invoices", "anonymous visitor", () =>
    reads.invoices(anon, invoice.id),
  );
  await expectNoRows("provider payment invoice lines", "anonymous visitor", () =>
    reads.invoiceLines(anon, invoice.id),
  );

  // ---------- an unrelated student ----------
  await expectNoRows("another building's maintenance requests", "an unrelated student", () =>
    reads.maintenance(student.client, req.id),
  );
  await expectNoRows("the service provider referral directory", "an unrelated student", () =>
    reads.referrals(student.client, provider.id),
  );
  await expectNoRows("provider payment invoices", "an unrelated student", () =>
    reads.invoices(student.client, invoice.id),
  );
  await expectNoRows("provider payment invoice lines", "an unrelated student", () =>
    reads.invoiceLines(student.client, invoice.id),
  );

  // ---------- writes ----------
  const anonAssign = await anon
    .from("maintenance_requests")
    .update({ status: "completed" })
    .eq("id", req.id)
    .select("id");
  check(
    "anonymous visitor cannot close a maintenance request",
    (anonAssign.data ?? []).length === 0,
    anonAssign.error?.message ?? "anonymous update applied",
  );

  const studentAssign = await student.client
    .from("maintenance_requests")
    .update({ assigned_provider_id: provider.id, status: "in_progress" })
    .eq("id", req.id)
    .select("id");
  check(
    "a student cannot assign or progress a maintenance request",
    (studentAssign.data ?? []).length === 0,
    studentAssign.error?.message ?? "student update applied",
  );

  const studentReferral = await student.client
    .from("service_providers")
    .insert({ name: `Student-added provider ${stamp}`, is_active: true })
    .select("id");
  if ((studentReferral.data ?? []).length) {
    cleanup.push(() =>
      admin
        .from("service_providers")
        .delete()
        .eq("id", (studentReferral.data as { id: string }[])[0].id),
    );
  }
  check(
    "a student cannot add a service provider referral",
    (studentReferral.data ?? []).length === 0,
    studentReferral.error?.message ?? "student insert applied",
  );

  const studentInvoice = await student.client
    .from("invoices")
    .update({ status: "paid", amount_paid: 4500 })
    .eq("id", invoice.id)
    .select("id");
  check(
    "a student cannot mark a provider payment as paid",
    (studentInvoice.data ?? []).length === 0,
    studentInvoice.error?.message ?? "student invoice update applied",
  );

  // ---------- the tokenised provider completion link ----------
  const badToken = await anon.rpc("provider_get_maintenance_request", {
    _token: crypto.randomUUID(),
  });
  check(
    "a guessed completion token returns no provider job card",
    (badToken.data ?? []).length === 0,
    badToken.error?.message ?? "random token returned a job card",
  );

  const goodToken = await anon.rpc("provider_get_maintenance_request", {
    _token: req.completion_token,
  });
  check(
    "the real completion token still opens the provider job card",
    (goodToken.data ?? []).length === 1,
    goodToken.error?.message ?? `${(goodToken.data ?? []).length} rows`,
  );

  // ---------- positive control ----------
  const mgrReq = await reads.maintenance(manager.client, req.id);
  check(
    "an operations manager can still open the maintenance request",
    (mgrReq.data ?? []).length === 1,
    mgrReq.error?.message ?? "manager blocked from maintenance",
  );

  const mgrProviders = await reads.referrals(manager.client, provider.id);
  check(
    "an operations manager can still open the provider referral directory",
    (mgrProviders.data ?? []).length === 1,
    mgrProviders.error?.message ?? "manager blocked from referrals",
  );

  const mgrInvoices = await reads.invoices(manager.client, invoice.id);
  check(
    "an operations manager can still open provider payments",
    (mgrInvoices.data ?? []).length === 1,
    mgrInvoices.error?.message ?? "manager blocked from invoices",
  );

  // ---------- signing out revokes access ----------
  await student.client.auth.signOut();
  await manager.client.auth.signOut();
  const afterSignOut = await reads.maintenance(manager.client, req.id);
  check(
    "after sign-out the former manager session can no longer read provider data",
    (afterSignOut.data ?? []).length === 0,
    afterSignOut.error?.message ?? "rows still readable after sign-out",
  );
}

main()
  .catch((e) => {
    console.error("Test harness error:", e instanceof Error ? e.message : e);
    results.push({ name: "harness", pass: false, detail: String(e) });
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
    process.exit(failed.length ? 1 : 0);
  });
