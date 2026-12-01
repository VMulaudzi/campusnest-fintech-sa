/**
 * End-to-end RLS test for UPDATING opportunities.
 *
 * Drives the real Data API (PostgREST) as freshly-created signed-in users to
 * verify who may edit draft fields and change publication status:
 *   - employer can edit draft fields on their own listing
 *   - employer with a VERIFIED org can flip is_active true/false
 *   - employer with an UNVERIFIED org cannot publish (drafts stay staged)
 *   - employer cannot re-assign a listing to another org or another poster
 *   - another employer, a student, and an anonymous caller are all blocked
 *   - finance officer can edit and publish/unpublish any listing
 *
 * Run with:  bun run test:opportunities-update-rls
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
  const email = `oppsupd-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Opps Upd ${label}` },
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
      name: `Opps Upd ${label} ${stamp}`,
      owner_user_id: ownerId,
      is_verified: verified,
      contact_email: `orgupd-${label}-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", data.id));
  return data.id as string;
}

/** Seeds a listing with the service role so the test starts from a known state. */
async function seedListing(opts: {
  postedBy: string | null;
  employerId: string | null;
  isActive: boolean;
  source?: string;
  label: string;
}) {
  const { data, error } = await admin
    .from("opportunities")
    .insert({
      type: "internship",
      title: `Opps Upd ${opts.label} ${stamp}`,
      provider_org: "Opps Upd Co",
      description: "original description",
      source: opts.source ?? "employer",
      is_active: opts.isActive,
      posted_by: opts.postedBy,
      employer_id: opts.employerId,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("opportunities").delete().eq("id", data.id));
  return data.id as string;
}

/** True when the update was blocked — either an explicit error or zero rows matched by RLS. */
async function updateBlocked(client: SupabaseClient, id: string, patch: Record<string, unknown>) {
  const { data, error } = await client.from("opportunities").update(patch).eq("id", id).select("id");
  return { blocked: Boolean(error) || (data ?? []).length === 0, error };
}

async function readRow(id: string) {
  const { data, error } = await admin
    .from("opportunities")
    .select("title, description, is_active, posted_by, employer_id")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

async function main() {
  const employer = await makeUser("employer", "employer");
  const otherEmployer = await makeUser("employer2", "employer");
  const student = await makeUser("student", "student");
  const finance = await makeUser("finance", "finance_officer");
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const unverifiedOrg = await makeOrg(employer.userId, false, "unverified");
  const verifiedOrg = await makeOrg(employer.userId, true, "verified");
  const foreignOrg = await makeOrg(otherEmployer.userId, true, "foreign");

  const draftUnverified = await seedListing({
    postedBy: employer.userId,
    employerId: unverifiedOrg,
    isActive: false,
    label: "draft-unverified",
  });
  const draftVerified = await seedListing({
    postedBy: employer.userId,
    employerId: verifiedOrg,
    isActive: false,
    label: "draft-verified",
  });
  const adminListing = await seedListing({
    postedBy: finance.userId,
    employerId: null,
    isActive: true,
    source: "admin",
    label: "admin-listing",
  });

  // ---------- employer editing their own draft fields ----------
  const { error: editErr } = await employer.client
    .from("opportunities")
    .update({ title: `Opps Upd edited ${stamp}`, description: "edited description", location: "Cape Town" })
    .eq("id", draftUnverified);
  check("employer can edit draft fields on their own listing", !editErr, editErr?.message ?? "");
  const editedRow = await readRow(draftUnverified);
  check(
    "edited draft fields are persisted",
    editedRow.description === "edited description" && editedRow.title.includes("edited"),
    JSON.stringify({ title: editedRow.title, description: editedRow.description }),
  );

  // ---------- status changes ----------
  const pubUnverified = await updateBlocked(employer.client, draftUnverified, { is_active: true });
  check(
    "employer with unverified org cannot publish",
    pubUnverified.blocked,
    pubUnverified.error?.message ?? "unexpectedly published",
  );
  check("unverified listing is still a draft", (await readRow(draftUnverified)).is_active === false);

  const { error: pubVerifiedErr } = await employer.client
    .from("opportunities")
    .update({ is_active: true })
    .eq("id", draftVerified);
  check("employer with verified org can publish", !pubVerifiedErr, pubVerifiedErr?.message ?? "");
  check("verified listing is now live", (await readRow(draftVerified)).is_active === true);

  const { error: unpubErr } = await employer.client
    .from("opportunities")
    .update({ is_active: false })
    .eq("id", draftVerified);
  check("employer can unpublish their own listing", !unpubErr, unpubErr?.message ?? "");
  check("verified listing is back to draft", (await readRow(draftVerified)).is_active === false);

  // ---------- ownership constraints on update ----------
  const reassignOrg = await updateBlocked(employer.client, draftVerified, { employer_id: foreignOrg });
  check(
    "employer cannot move a listing to another org",
    reassignOrg.blocked,
    reassignOrg.error?.message ?? "unexpectedly updated",
  );
  check("employer_id unchanged after reassign attempt", (await readRow(draftVerified)).employer_id === verifiedOrg);

  const reassignPoster = await updateBlocked(employer.client, draftVerified, { posted_by: otherEmployer.userId });
  check(
    "employer cannot hand their listing to another poster",
    reassignPoster.blocked,
    reassignPoster.error?.message ?? "unexpectedly updated",
  );
  check("posted_by unchanged after handover attempt", (await readRow(draftVerified)).posted_by === employer.userId);

  // ---------- unauthorized users ----------
  const byOtherEmployer = await updateBlocked(otherEmployer.client, draftVerified, { title: "hijacked" });
  check(
    "another employer cannot edit the listing",
    byOtherEmployer.blocked,
    byOtherEmployer.error?.message ?? "unexpectedly updated",
  );

  const byOtherEmployerPublish = await updateBlocked(otherEmployer.client, draftVerified, { is_active: true });
  check(
    "another employer cannot publish the listing",
    byOtherEmployerPublish.blocked,
    byOtherEmployerPublish.error?.message ?? "unexpectedly published",
  );

  const byStudent = await updateBlocked(student.client, draftVerified, { title: "student edit" });
  check("student cannot edit a listing", byStudent.blocked, byStudent.error?.message ?? "unexpectedly updated");

  const byStudentAdminListing = await updateBlocked(student.client, adminListing, { is_active: false });
  check(
    "student cannot change status on an admin listing",
    byStudentAdminListing.blocked,
    byStudentAdminListing.error?.message ?? "unexpectedly updated",
  );

  const byAnon = await updateBlocked(anon, adminListing, { title: "anon edit" });
  check("anonymous caller cannot edit a listing", byAnon.blocked, byAnon.error?.message ?? "unexpectedly updated");

  check("listing survived all unauthorized attempts", (await readRow(draftVerified)).title.includes("draft-verified"));

  // ---------- finance officer ----------
  const { error: finEditErr } = await finance.client
    .from("opportunities")
    .update({ description: "reviewed by finance", is_active: true })
    .eq("id", draftUnverified);
  check("finance officer can edit and publish any listing", !finEditErr, finEditErr?.message ?? "");
  const finRow = await readRow(draftUnverified);
  check(
    "finance officer changes are persisted",
    finRow.is_active === true && finRow.description === "reviewed by finance",
    JSON.stringify({ is_active: finRow.is_active, description: finRow.description }),
  );

  const { error: finUnpubErr } = await finance.client
    .from("opportunities")
    .update({ is_active: false })
    .eq("id", adminListing);
  check("finance officer can unpublish an admin listing", !finUnpubErr, finUnpubErr?.message ?? "");
  check("admin listing is unpublished", (await readRow(adminListing)).is_active === false);

  for (const c of [employer.client, otherEmployer.client, student.client, finance.client]) {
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
