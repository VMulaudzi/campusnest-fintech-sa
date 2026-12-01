/**
 * End-to-end test: after an opportunity is deleted, its detail page 404s.
 *
 * Publishes a listing as a real employer, confirms signed-in readers can load
 * it, deletes it, then asserts GET /opportunities/$id returns HTTP 404 — for an
 * anonymous visitor, a signed-in student, an employer who does not own the
 * listing, and the owner. Because the route loader reads the listing through
 * the Data API, each role's loader outcome is also verified directly (the fetch
 * the loader makes must come back empty, which is what makes it throw
 * notFound()).
 *
 * Note: reads on `opportunities` are authenticated-only, and the server render
 * carries no session, so the page 404s for anonymous visitors regardless.
 *
 * Run with:  bun run test:opportunity-detail-404
 * Requires the dev server on http://localhost:8080 (override with APP_URL).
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
const APP_URL = (process.env.APP_URL ?? "http://localhost:8080").replace(/\/$/, "");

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
  const email = `oppdetail-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Opp Detail ${label}` },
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
  const { data: session, error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, client, accessToken: session.session!.access_token };
}

async function makeOrg(ownerId: string, label: string) {
  const { data, error } = await admin
    .from("employer_orgs")
    .insert({
      name: `Opp Detail Org ${label} ${stamp}`,
      owner_user_id: ownerId,
      is_verified: true,
      contact_email: `orgdetail-${label}-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", data.id));
  return data.id as string;
}

/** GET the detail page the way a browser would; returns the HTTP status. */
async function pageStatus(id: string, accessToken?: string) {
  const res = await fetch(`${APP_URL}/opportunities/${id}`, {
    headers: {
      accept: "text/html",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    redirect: "manual",
  });
  await res.text();
  return res.status;
}

/** The exact read the route loader performs; empty result => loader throws notFound(). */
async function loaderSees(client: SupabaseClient, id: string) {
  const { data, error } = await client
    .from("opportunities")
    .select("id, title, provider_org, type")
    .eq("id", id)
    .maybeSingle();
  return !error && Boolean(data);
}

async function main() {
  const owner = await makeUser("owner", "employer");
  const otherEmployer = await makeUser("employer2", "employer");
  const student = await makeUser("student", "student");
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const org = await makeOrg(owner.userId, "mine");

  // ---------- publish ----------
  const { data: created, error: insErr } = await owner.client
    .from("opportunities")
    .insert({
      type: "internship",
      title: `Opp Detail Listing ${stamp}`,
      provider_org: "Opp Detail Co",
      description: "detail-page 404 fixture",
      source: "employer",
      is_active: true,
      posted_by: owner.userId,
      employer_id: org,
    })
    .select("id")
    .single();
  check("employer can publish a listing", !insErr && Boolean(created), insErr?.message ?? "");
  if (!created) throw new Error("listing was not created");
  const id = created.id as string;
  cleanup.push(() => admin.from("opportunities").delete().eq("id", id));

  // ---------- while live: signed-in readers can load it ----------
  // Reads on `opportunities` are authenticated-only, so an anonymous visitor
  // never sees a listing — live or deleted.
  check("anonymous loader read cannot see the live listing (auth-only reads)", !(await loaderSees(anon, id)));
  check("student loader read finds the live listing", await loaderSees(student.client, id));
  check(
    "non-owner employer loader read finds the live listing",
    await loaderSees(otherEmployer.client, id),
  );

  // ---------- delete ----------
  const { error: delErr } = await owner.client.from("opportunities").delete().eq("id", id);
  check("owner can delete their listing", !delErr, delErr?.message ?? "");
  const { data: stillThere } = await admin.from("opportunities").select("id").eq("id", id).maybeSingle();
  check("row is removed from the database", !stillThere);

  // ---------- after delete: 404 for everyone ----------
  const anonStatus = await pageStatus(id);
  check("anonymous visitor gets 404 on the detail page", anonStatus === 404, `status ${anonStatus}`);

  const studentStatus = await pageStatus(id, student.accessToken);
  check("student gets 404 on the detail page", studentStatus === 404, `status ${studentStatus}`);

  const otherEmployerStatus = await pageStatus(id, otherEmployer.accessToken);
  check(
    "non-owner employer gets 404 on the detail page",
    otherEmployerStatus === 404,
    `status ${otherEmployerStatus}`,
  );

  const ownerStatus = await pageStatus(id, owner.accessToken);
  check("owner gets 404 on the detail page", ownerStatus === 404, `status ${ownerStatus}`);

  // The loader's own data read must be empty for each role — that is what makes it 404.
  check("anonymous loader read is empty after delete", !(await loaderSees(anon, id)));
  check("student loader read is empty after delete", !(await loaderSees(student.client, id)));
  check(
    "non-owner employer loader read is empty after delete",
    !(await loaderSees(otherEmployer.client, id)),
  );
  check("owner loader read is empty after delete", !(await loaderSees(owner.client, id)));

  // A malformed id must also 404 rather than error.
  const badStatus = await pageStatus("not-a-uuid");
  check("malformed id returns 404", badStatus === 404, `status ${badStatus}`);

  for (const c of [owner.client, otherEmployer.client, student.client]) {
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
