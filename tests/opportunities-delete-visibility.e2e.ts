/**
 * End-to-end test: after an employer deletes their opportunity, it disappears
 * from every reader's view.
 *
 * Signs in as a real employer, publishes a listing, confirms it is visible to a
 * student (the authenticated opportunity list, filtered queries and the detail
 * fetch), deletes it through the Data API, then re-runs every one of those reads
 * for the student, an anonymous visitor and the employer to prove the row is
 * gone everywhere — including the counts the list pages render from.
 *
 * Run with:  bun run test:opportunities-delete-visibility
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
  const email = `oppsvis-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Opps Vis ${label}` },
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

async function makeOrg(ownerId: string) {
  const { data, error } = await admin
    .from("employer_orgs")
    .insert({
      name: `Opps Vis Org ${stamp}`,
      owner_user_id: ownerId,
      is_verified: true,
      contact_email: `orgvis-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", data.id));
  return data.id as string;
}

const TITLE = `Opps Vis Listing ${stamp}`;

/** Mirrors the reads the Nexus opportunity list page makes. */
async function listContains(client: SupabaseClient, id: string) {
  const { data } = await client
    .from("opportunities")
    .select("id, title, type, is_active")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(200);
  return (data ?? []).some((r) => r.id === id);
}

/** Mirrors a type-filtered list query (e.g. "Internships" tab). */
async function filteredListContains(client: SupabaseClient, id: string) {
  const { data } = await client
    .from("opportunities")
    .select("id")
    .eq("is_active", true)
    .eq("type", "internship")
    .ilike("title", `%Opps Vis Listing ${stamp}%`);
  return (data ?? []).some((r) => r.id === id);
}

/** Mirrors the detail page fetch. */
async function detailVisible(client: SupabaseClient, id: string) {
  const { data } = await client.from("opportunities").select("id, title").eq("id", id).maybeSingle();
  return Boolean(data);
}

async function countVisible(client: SupabaseClient) {
  const { count } = await client
    .from("opportunities")
    .select("id", { count: "exact", head: true })
    .eq("is_active", true)
    .ilike("title", `%Opps Vis Listing ${stamp}%`);
  return count ?? 0;
}

async function main() {
  const employer = await makeUser("employer", "employer");
  const student = await makeUser("student", "student");
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const org = await makeOrg(employer.userId);

  // ---------- employer publishes a listing ----------
  const { data: created, error: insErr } = await employer.client
    .from("opportunities")
    .insert({
      type: "internship",
      title: TITLE,
      provider_org: "Opps Vis Co",
      description: "visible until deleted",
      source: "employer",
      is_active: true,
      posted_by: employer.userId,
      employer_id: org,
    })
    .select("id")
    .single();
  check("employer can publish a listing", !insErr && Boolean(created), insErr?.message ?? "");
  if (!created) throw new Error("listing was not created");
  const id = created.id as string;
  cleanup.push(() => admin.from("opportunities").delete().eq("id", id));

  // ---------- before delete: the listing is discoverable ----------
  check("student sees the listing in the opportunity list", await listContains(student.client, id));
  check("student sees the listing in a filtered list", await filteredListContains(student.client, id));
  check("student can open the listing detail", await detailVisible(student.client, id));
  check("student list count includes the listing", (await countVisible(student.client)) === 1);
  check("employer sees their own listing", await listContains(employer.client, id));

  // ---------- employer deletes it ----------
  const { error: delErr } = await employer.client.from("opportunities").delete().eq("id", id);
  check("employer can delete their own listing", !delErr, delErr?.message ?? "");

  const { data: adminRow } = await admin.from("opportunities").select("id").eq("id", id).maybeSingle();
  check("row is removed from the database", !adminRow);

  // ---------- after delete: gone for every reader ----------
  check("student no longer sees it in the opportunity list", !(await listContains(student.client, id)));
  check("student no longer sees it in a filtered list", !(await filteredListContains(student.client, id)));
  check("student detail fetch returns nothing", !(await detailVisible(student.client, id)));
  check("student list count is back to zero", (await countVisible(student.client)) === 0);

  check("anonymous visitor does not see it in the list", !(await listContains(anon, id)));
  check("anonymous visitor does not see it in a filtered list", !(await filteredListContains(anon, id)));
  check("anonymous detail fetch returns nothing", !(await detailVisible(anon, id)));
  check("anonymous list count is zero", (await countVisible(anon)) === 0);

  check("employer no longer sees it in their own list", !(await listContains(employer.client, id)));
  check("employer detail fetch returns nothing", !(await detailVisible(employer.client, id)));

  for (const c of [employer.client, student.client]) {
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
