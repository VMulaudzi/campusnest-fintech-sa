/**
 * End-to-end RLS test for DELETING opportunities.
 *
 * Drives the real Data API (PostgREST) as freshly-created signed-in users to
 * verify who may remove a listing:
 *   - an employer can delete their own listing (draft or published)
 *   - an employer cannot delete a listing posted by someone else
 *   - an employer cannot delete a listing tied to an org they do not own
 *   - a listing with no employer_id is not deletable by an employer
 *   - students and anonymous callers are blocked entirely
 *   - finance officers / admins can delete any listing
 *
 * Run with:  bun run test:opportunities-delete-rls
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
  const email = `oppsdel-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Opps Del ${label}` },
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
      name: `Opps Del ${label} ${stamp}`,
      owner_user_id: ownerId,
      is_verified: verified,
      contact_email: `orgdel-${label}-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", data.id));
  return data.id as string;
}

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
      title: `Opps Del ${opts.label} ${stamp}`,
      provider_org: "Opps Del Co",
      description: "delete-rls fixture",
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

/** True when the delete was blocked — either an explicit error or zero rows matched by RLS. */
async function deleteBlocked(client: SupabaseClient, id: string) {
  const { data, error } = await client.from("opportunities").delete().eq("id", id).select("id");
  return { blocked: Boolean(error) || (data ?? []).length === 0, error };
}

/** Reads with the service role so RLS cannot mask whether the row survived. */
async function rowExists(id: string) {
  const { data, error } = await admin.from("opportunities").select("id").eq("id", id).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

async function main() {
  const employer = await makeUser("employer", "employer");
  const otherEmployer = await makeUser("employer2", "employer");
  const student = await makeUser("student", "student");
  const finance = await makeUser("finance", "finance_officer");
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const myOrg = await makeOrg(employer.userId, true, "mine");
  const foreignOrg = await makeOrg(otherEmployer.userId, true, "foreign");

  // ---------- employer deleting their own listings ----------
  const ownDraft = await seedListing({
    postedBy: employer.userId,
    employerId: myOrg,
    isActive: false,
    label: "own-draft",
  });
  const { error: delDraftErr } = await employer.client.from("opportunities").delete().eq("id", ownDraft);
  check("employer can delete their own draft", !delDraftErr, delDraftErr?.message ?? "");
  check("own draft is gone from the database", !(await rowExists(ownDraft)));

  const ownLive = await seedListing({
    postedBy: employer.userId,
    employerId: myOrg,
    isActive: true,
    label: "own-live",
  });
  const { error: delLiveErr } = await employer.client.from("opportunities").delete().eq("id", ownLive);
  check("employer can delete their own published listing", !delLiveErr, delLiveErr?.message ?? "");
  check("own published listing is gone from the database", !(await rowExists(ownLive)));

  // ---------- ownership constraints ----------
  const foreignListing = await seedListing({
    postedBy: otherEmployer.userId,
    employerId: foreignOrg,
    isActive: true,
    label: "foreign",
  });
  const byEmployerOnForeign = await deleteBlocked(employer.client, foreignListing);
  check(
    "employer cannot delete another employer's listing",
    byEmployerOnForeign.blocked,
    byEmployerOnForeign.error?.message ?? "unexpectedly deleted",
  );
  check("another employer's listing survived", await rowExists(foreignListing));

  // Posted by me, but attached to an org I do not own.
  const mineOnForeignOrg = await seedListing({
    postedBy: employer.userId,
    employerId: foreignOrg,
    isActive: false,
    label: "mine-foreign-org",
  });
  const byEmployerOnForeignOrg = await deleteBlocked(employer.client, mineOnForeignOrg);
  check(
    "employer cannot delete a listing tied to an org they do not own",
    byEmployerOnForeignOrg.blocked,
    byEmployerOnForeignOrg.error?.message ?? "unexpectedly deleted",
  );
  check("listing on a foreign org survived", await rowExists(mineOnForeignOrg));

  // Posted by me, but with no employer_id (admin-style row).
  const mineNoOrg = await seedListing({
    postedBy: employer.userId,
    employerId: null,
    isActive: false,
    source: "admin",
    label: "mine-no-org",
  });
  const byEmployerNoOrg = await deleteBlocked(employer.client, mineNoOrg);
  check(
    "employer cannot delete an org-less listing",
    byEmployerNoOrg.blocked,
    byEmployerNoOrg.error?.message ?? "unexpectedly deleted",
  );
  check("org-less listing survived", await rowExists(mineNoOrg));

  // ---------- unauthorized users ----------
  const adminListing = await seedListing({
    postedBy: finance.userId,
    employerId: null,
    isActive: true,
    source: "admin",
    label: "admin-listing",
  });

  const byStudent = await deleteBlocked(student.client, adminListing);
  check("student cannot delete a listing", byStudent.blocked, byStudent.error?.message ?? "unexpectedly deleted");

  const byStudentOnForeign = await deleteBlocked(student.client, foreignListing);
  check(
    "student cannot delete an employer listing",
    byStudentOnForeign.blocked,
    byStudentOnForeign.error?.message ?? "unexpectedly deleted",
  );

  const byAnon = await deleteBlocked(anon, adminListing);
  check("anonymous caller cannot delete a listing", byAnon.blocked, byAnon.error?.message ?? "unexpectedly deleted");

  const byAnonForeign = await deleteBlocked(anon, foreignListing);
  check(
    "anonymous caller cannot delete an employer listing",
    byAnonForeign.blocked,
    byAnonForeign.error?.message ?? "unexpectedly deleted",
  );

  check("admin listing survived unauthorized attempts", await rowExists(adminListing));
  check("employer listing survived unauthorized attempts", await rowExists(foreignListing));

  // ---------- finance officer ----------
  const { error: finDelErr } = await finance.client.from("opportunities").delete().eq("id", adminListing);
  check("finance officer can delete an admin listing", !finDelErr, finDelErr?.message ?? "");
  check("admin listing is gone from the database", !(await rowExists(adminListing)));

  const { error: finDelEmpErr } = await finance.client.from("opportunities").delete().eq("id", foreignListing);
  check("finance officer can delete any employer listing", !finDelEmpErr, finDelEmpErr?.message ?? "");
  check("employer listing is gone from the database", !(await rowExists(foreignListing)));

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
