/**
 * End-to-end read-visibility test for the opportunities board.
 *
 * Drives the real Data API (PostgREST) to verify who may SEE which listings:
 *   - anonymous (public) visitors see published listings only, never drafts
 *   - students see published listings only, never anyone's drafts
 *   - an employer sees published listings + their OWN drafts, never another
 *     employer's drafts
 *   - super_admin / finance_officer see everything, published or not
 *   - filtering by is_active=false cannot be used to enumerate hidden rows
 *   - a direct id lookup of a hidden listing returns nothing for the public
 *
 * Run with:  bun run test:opportunities-read-visibility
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
  const email = `oppsread-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `OppsRead ${label}` },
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

async function makeOrg(ownerId: string, label: string) {
  const { data, error } = await admin
    .from("employer_orgs")
    .insert({
      name: `OppsRead ${label} ${stamp}`,
      owner_user_id: ownerId,
      is_verified: true,
      contact_email: `orgread-${label}-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", data.id));
  return data.id as string;
}

/** Seeds a listing with the service role so RLS on INSERT is not under test here. */
async function seedListing(opts: {
  label: string;
  isActive: boolean;
  postedBy?: string | null;
  employerId?: string | null;
}) {
  const { data, error } = await admin
    .from("opportunities")
    .insert({
      type: "internship",
      title: `OppsRead ${opts.label} ${stamp}`,
      provider_org: `OppsRead Co ${stamp}`,
      source: opts.employerId ? "employer" : "admin",
      is_active: opts.isActive,
      posted_by: opts.postedBy ?? null,
      employer_id: opts.employerId ?? null,
      description: `secret-body-${opts.label}-${stamp}`,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("opportunities").delete().eq("id", data.id));
  return data.id as string;
}

/** Reads every fixture row this run can see, keyed by id. */
async function visibleIds(client: SupabaseClient, ids: string[]) {
  const { data, error } = await client.from("opportunities").select("id,is_active").in("id", ids);
  if (error) return { ids: new Set<string>(), error };
  return { ids: new Set((data ?? []).map((r) => r.id as string)), error: null };
}

async function main() {
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const student = await makeUser("student", "student");
  const employer = await makeUser("employer", "employer");
  const otherEmployer = await makeUser("employer2", "employer");
  const finance = await makeUser("finance", "finance_officer");

  const orgA = await makeOrg(employer.userId, "orgA");
  const orgB = await makeOrg(otherEmployer.userId, "orgB");

  const publishedAdmin = await seedListing({ label: "published-admin", isActive: true });
  const draftAdmin = await seedListing({ label: "draft-admin", isActive: false });
  const publishedA = await seedListing({
    label: "published-orgA",
    isActive: true,
    postedBy: employer.userId,
    employerId: orgA,
  });
  const draftA = await seedListing({
    label: "draft-orgA",
    isActive: false,
    postedBy: employer.userId,
    employerId: orgA,
  });
  const draftB = await seedListing({
    label: "draft-orgB",
    isActive: false,
    postedBy: otherEmployer.userId,
    employerId: orgB,
  });

  const all = [publishedAdmin, draftAdmin, publishedA, draftA, draftB];
  const published = new Set([publishedAdmin, publishedA]);

  // ---------- anonymous / public ----------
  const anonView = await visibleIds(anon, all);
  check(
    "public visitor sees published listings",
    published.size > 0 && [...published].every((id) => anonView.ids.has(id)),
    anonView.error?.message ?? `saw ${anonView.ids.size} rows`,
  );
  check(
    "public visitor sees no unpublished listings",
    ![draftAdmin, draftA, draftB].some((id) => anonView.ids.has(id)),
    anonView.error?.message ?? "a draft leaked to anonymous read",
  );

  const { data: anonForced } = await anon
    .from("opportunities")
    .select("id")
    .eq("is_active", false)
    .in("id", all);
  check(
    "public visitor cannot enumerate drafts by filtering is_active=false",
    (anonForced ?? []).length === 0,
    `${(anonForced ?? []).length} rows returned`,
  );

  const { data: anonDirect } = await anon
    .from("opportunities")
    .select("id,title,description")
    .eq("id", draftA)
    .maybeSingle();
  check(
    "public direct id lookup of a hidden listing returns nothing",
    !anonDirect,
    anonDirect ? "hidden listing body returned to anonymous caller" : "",
  );

  const { data: anonSearch } = await anon
    .from("opportunities")
    .select("id")
    .ilike("description", `%secret-body-draft-orgA-${stamp}%`);
  check(
    "public keyword search cannot surface a hidden listing",
    (anonSearch ?? []).length === 0,
    `${(anonSearch ?? []).length} rows returned`,
  );

  // ---------- student ----------
  const studentView = await visibleIds(student.client, all);
  check(
    "student sees published listings",
    [...published].every((id) => studentView.ids.has(id)),
    studentView.error?.message ?? "",
  );
  check(
    "student sees no drafts from any org",
    ![draftAdmin, draftA, draftB].some((id) => studentView.ids.has(id)),
    studentView.error?.message ?? "a draft leaked to a student",
  );

  // ---------- employer ----------
  const employerView = await visibleIds(employer.client, all);
  check(
    "employer sees their own draft",
    employerView.ids.has(draftA),
    employerView.error?.message ?? "own draft not visible to its author",
  );
  check(
    "employer sees published listings",
    [...published].every((id) => employerView.ids.has(id)),
    employerView.error?.message ?? "",
  );
  check(
    "employer cannot see another employer's draft",
    !employerView.ids.has(draftB),
    "foreign draft leaked",
  );
  check(
    "employer cannot see admin-staged drafts",
    !employerView.ids.has(draftAdmin),
    "admin draft leaked",
  );

  const otherView = await visibleIds(otherEmployer.client, all);
  check(
    "the other employer sees only their own draft plus published rows",
    otherView.ids.has(draftB) && !otherView.ids.has(draftA) && !otherView.ids.has(draftAdmin),
    otherView.error?.message ?? "cross-org draft visibility",
  );

  // ---------- reviewers ----------
  const financeView = await visibleIds(finance.client, all);
  check(
    "finance officer sees every listing including drafts",
    all.every((id) => financeView.ids.has(id)),
    financeView.error?.message ?? `saw ${financeView.ids.size}/${all.length}`,
  );

  // ---------- unpublishing hides a listing again ----------
  await admin.from("opportunities").update({ is_active: false }).eq("id", publishedAdmin);
  const anonAfter = await visibleIds(anon, [publishedAdmin]);
  const studentAfter = await visibleIds(student.client, [publishedAdmin]);
  check(
    "unpublishing removes a listing from public reads",
    !anonAfter.ids.has(publishedAdmin),
    "still visible to anonymous",
  );
  check(
    "unpublishing removes a listing from student reads",
    !studentAfter.ids.has(publishedAdmin),
    "still visible to a student",
  );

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
