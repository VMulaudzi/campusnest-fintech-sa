/**
 * End-to-end RLS test for the opportunities board.
 *
 * Drives the real Data API (PostgREST) as freshly-created signed-in users to
 * verify that:
 *   - a student CANNOT insert or publish opportunities at all
 *   - an employer can only post under an employer org they own
 *   - an employer with an UNVERIFIED org can only stage drafts (is_active=false)
 *   - an employer with a VERIFIED org can publish (is_active=true)
 *   - employers cannot edit or publish someone else's listing
 *   - a finance officer can post/publish freely
 *
 * Run with:  bun run test:opportunities-rls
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
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const stamp = Date.now();
const cleanup: Array<() => Promise<unknown>> = [];

async function makeUser(label: string, role: string | null) {
  const email = `opps-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Opps ${label}` },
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
  return { userId, client };
}

async function makeOrg(ownerId: string, verified: boolean, label: string) {
  const { data, error } = await admin
    .from("employer_orgs")
    .insert({
      name: `Opps Test ${label} ${stamp}`,
      owner_user_id: ownerId,
      is_verified: verified,
      contact_email: `org-${label}-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", data.id));
  return data.id as string;
}

function tryInsert(client: SupabaseClient, payload: Record<string, unknown>) {
  return client
    .from("opportunities")
    .insert({
      type: "internship",
      title: `Opps RLS ${stamp}`,
      provider_org: "Opps Test Co",
      source: "employer",
      is_active: false,
      ...payload,
    })
    .select("id")
    .maybeSingle()
    .then(({ data, error }) => {
      if (data?.id) cleanup.push(() => admin.from("opportunities").delete().eq("id", data.id));
      return { ok: !error, id: data?.id as string | undefined, error };
    });
}

async function main() {
  const student = await makeUser("student", "student");
  const employer = await makeUser("employer", "employer");
  const otherEmployer = await makeUser("employer2", "employer");
  const finance = await makeUser("finance", "finance_officer");

  const unverifiedOrg = await makeOrg(employer.userId, false, "unverified");
  const verifiedOrg = await makeOrg(employer.userId, true, "verified");
  const foreignOrg = await makeOrg(otherEmployer.userId, true, "foreign");

  // ---------- student ----------
  const studentDraft = await tryInsert(student.client, {
    posted_by: student.userId,
    employer_id: unverifiedOrg,
  });
  check("student cannot insert an opportunity", !studentDraft.ok, studentDraft.error?.message ?? "unexpectedly inserted");

  const studentPublish = await tryInsert(student.client, {
    posted_by: student.userId,
    employer_id: verifiedOrg,
    is_active: true,
  });
  check("student cannot publish an opportunity", !studentPublish.ok, studentPublish.error?.message ?? "unexpectedly inserted");

  const studentNoEmployer = await tryInsert(student.client, {
    posted_by: student.userId,
    employer_id: null,
    source: "admin",
  });
  check(
    "student cannot insert an admin-sourced opportunity",
    !studentNoEmployer.ok,
    studentNoEmployer.error?.message ?? "unexpectedly inserted",
  );

  // ---------- employer ownership ----------
  const draftOwn = await tryInsert(employer.client, {
    posted_by: employer.userId,
    employer_id: unverifiedOrg,
  });
  check("employer can stage a draft for their own org", draftOwn.ok, draftOwn.error?.message ?? "");

  const publishUnverified = await tryInsert(employer.client, {
    posted_by: employer.userId,
    employer_id: unverifiedOrg,
    is_active: true,
  });
  check(
    "employer with unverified org cannot publish",
    !publishUnverified.ok,
    publishUnverified.error?.message ?? "unexpectedly inserted",
  );

  const publishVerified = await tryInsert(employer.client, {
    posted_by: employer.userId,
    employer_id: verifiedOrg,
    is_active: true,
  });
  check("employer with verified org can publish", publishVerified.ok, publishVerified.error?.message ?? "");

  const foreign = await tryInsert(employer.client, {
    posted_by: employer.userId,
    employer_id: foreignOrg,
  });
  check("employer cannot post under someone else's org", !foreign.ok, foreign.error?.message ?? "unexpectedly inserted");

  const spoofPoster = await tryInsert(employer.client, {
    posted_by: otherEmployer.userId,
    employer_id: verifiedOrg,
  });
  check("employer cannot attribute a listing to another user", !spoofPoster.ok, spoofPoster.error?.message ?? "unexpectedly inserted");

  const noEmployerId = await tryInsert(employer.client, {
    posted_by: employer.userId,
    employer_id: null,
  });
  check("employer cannot post without an org", !noEmployerId.ok, noEmployerId.error?.message ?? "unexpectedly inserted");

  const adminSource = await tryInsert(employer.client, {
    posted_by: employer.userId,
    employer_id: verifiedOrg,
    source: "admin",
  });
  check("employer cannot fake an admin-sourced listing", !adminSource.ok, adminSource.error?.message ?? "unexpectedly inserted");

  // ---------- updates ----------
  if (draftOwn.id) {
    const { error: selfUpd } = await employer.client
      .from("opportunities")
      .update({ title: `Opps RLS ${stamp} edited` })
      .eq("id", draftOwn.id);
    check("employer can edit their own draft", !selfUpd, selfUpd?.message ?? "");

    const { data: pubRows, error: pubErr } = await employer.client
      .from("opportunities")
      .update({ is_active: true })
      .eq("id", draftOwn.id)
      .select("id");
    check(
      "employer cannot publish a draft from an unverified org",
      Boolean(pubErr) || (pubRows ?? []).length === 0,
      pubErr?.message ?? "unexpectedly published",
    );

    const { data: foreignRows, error: foreignErr } = await otherEmployer.client
      .from("opportunities")
      .update({ title: "hijacked" })
      .eq("id", draftOwn.id)
      .select("id");
    check(
      "another employer cannot edit that listing",
      Boolean(foreignErr) || (foreignRows ?? []).length === 0,
      foreignErr?.message ?? "unexpectedly updated",
    );

    const { data: studentRows, error: studentUpdErr } = await student.client
      .from("opportunities")
      .update({ is_active: true })
      .eq("id", draftOwn.id)
      .select("id");
    check(
      "student cannot publish another user's listing",
      Boolean(studentUpdErr) || (studentRows ?? []).length === 0,
      studentUpdErr?.message ?? "unexpectedly published",
    );
  }

  // ---------- finance officer ----------
  const financePost = await tryInsert(finance.client, {
    posted_by: finance.userId,
    employer_id: null,
    source: "admin",
    is_active: true,
  });
  check("finance officer can publish directly", financePost.ok, financePost.error?.message ?? "");

  for (const c of [student.client, employer.client, otherEmployer.client, finance.client]) {
    await c.auth.signOut();
  }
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
