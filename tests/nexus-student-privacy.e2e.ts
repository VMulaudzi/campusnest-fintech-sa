/**
 * Nexus student privacy: a student may only see and change their OWN Nexus
 * profile, matches, alerts, opportunity applications, gap-funding requests
 * and housing applications. Employers may only see the profile of a student
 * who actually applied to one of their listings — never someone who merely
 * saved a listing as "interested".
 *
 * Run with:  bun run test:nexus-student-privacy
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

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function makeUser(label: string, role: string) {
  const email = `nexuspriv-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `NexusPriv ${label}` },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  await admin.from("user_roles").delete().eq("user_id", userId);
  await must(admin.from("user_roles").insert({ user_id: userId, role }), "role");
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, client };
}

async function seedStudent(
  userId: string,
  label: string,
  opportunityId: string,
  appStatus: string,
) {
  const profile = await must(
    admin
      .from("student_profiles")
      .insert({
        user_id: userId,
        full_name: `Secret ${label}`,
        phone: "+27820000000",
        bio: `bio-${label}`,
      })
      .select("id")
      .single(),
    "student profile",
  );
  cleanup.push(() => admin.from("student_profiles").delete().eq("id", profile.id));

  const app = await must(
    admin
      .from("opportunity_applications")
      .insert({ user_id: userId, opportunity_id: opportunityId, status: appStatus })
      .select("id")
      .single(),
    "opportunity application",
  );
  cleanup.push(() => admin.from("opportunity_applications").delete().eq("id", app.id));

  const match = await must(
    admin
      .from("opportunity_matches")
      .insert({ user_id: userId, opportunity_id: opportunityId, score: 90, reason: `why-${label}` })
      .select("id")
      .single(),
    "match",
  );
  cleanup.push(() => admin.from("opportunity_matches").delete().eq("id", match.id));

  const notif = await must(
    admin
      .from("opportunity_notifications")
      .insert({
        user_id: userId,
        opportunity_id: opportunityId,
        kind: "new_match",
        message: `msg-${label}`,
      })
      .select("id")
      .single(),
    "notification",
  );
  cleanup.push(() => admin.from("opportunity_notifications").delete().eq("id", notif.id));

  const gap = await must(
    admin
      .from("gap_funding_requests")
      .insert({ user_id: userId, monthly_shortfall: 1000, total_requested: 10000 })
      .select("id")
      .single(),
    "gap request",
  );
  cleanup.push(() => admin.from("gap_funding_requests").delete().eq("id", gap.id));

  const student = await must(
    admin
      .from("students")
      .insert({ user_id: userId, first_name: "Secret", last_name: label })
      .select("id")
      .single(),
    "student record",
  );
  cleanup.push(() => admin.from("students").delete().eq("id", student.id));

  const housing = await must(
    admin
      .from("applications")
      .insert({ student_id: student.id, academic_year: 2027 })
      .select("id")
      .single(),
    "housing application",
  );
  cleanup.push(() => admin.from("applications").delete().eq("id", housing.id));

  return {
    profileId: profile.id,
    appId: app.id,
    matchId: match.id,
    notifId: notif.id,
    gapId: gap.id,
    studentId: student.id,
    housingId: housing.id,
  };
}

async function count(client: SupabaseClient, table: string, column: string, value: string) {
  const { data, error } = await client.from(table).select("id").eq(column, value);
  return { n: (data ?? []).length, error: error?.message ?? null };
}

async function main() {
  const listing = await must(
    admin
      .from("opportunities")
      .insert({
        type: "internship",
        title: `NexusPriv ${stamp}`,
        provider_org: "NexusPriv Co",
        source: "admin",
        is_active: true,
      })
      .select("id")
      .single(),
    "listing",
  );
  cleanup.push(() => admin.from("opportunities").delete().eq("id", listing.id));

  const a = await makeUser("a", "student");
  const b = await makeUser("b", "student");
  const employer = await makeUser("emp", "employer");
  await must(
    admin.from("opportunities").update({ posted_by: employer.userId }).eq("id", listing.id),
    "set poster",
  );

  const rowsA = await seedStudent(a.userId, "a", listing.id, "applied");
  const rowsB = await seedStudent(b.userId, "b", listing.id, "interested");

  // ---------- student A reads own data ----------
  check(
    "student sees own Nexus profile",
    (await count(a.client, "student_profiles", "user_id", a.userId)).n === 1,
  );
  check(
    "student sees own opportunity application",
    (await count(a.client, "opportunity_applications", "user_id", a.userId)).n === 1,
  );
  check(
    "student sees own housing application",
    (await count(a.client, "applications", "id", rowsA.housingId)).n === 1,
  );

  // ---------- student A cannot read B ----------
  for (const [table, col, val] of [
    ["student_profiles", "user_id", b.userId],
    ["opportunity_applications", "user_id", b.userId],
    ["opportunity_matches", "user_id", b.userId],
    ["opportunity_notifications", "user_id", b.userId],
    ["gap_funding_requests", "user_id", b.userId],
    ["applications", "id", rowsB.housingId],
    ["students", "id", rowsB.studentId],
  ] as const) {
    const r = await count(a.client, table, col, val);
    check(`student cannot read another student's ${table}`, r.n === 0, r.error ?? `${r.n} rows`);
  }

  // ---------- student A cannot change B ----------
  await a.client.from("student_profiles").update({ bio: "hacked" }).eq("user_id", b.userId);
  const bProfile = await must(
    admin.from("student_profiles").select("bio").eq("id", rowsB.profileId).single(),
    "reread",
  );
  check(
    "student cannot edit another student's profile",
    bProfile.bio === "bio-b",
    String(bProfile.bio),
  );

  await a.client
    .from("opportunity_applications")
    .update({ status: "withdrawn" })
    .eq("user_id", b.userId);
  const bApp = await must(
    admin.from("opportunity_applications").select("status").eq("id", rowsB.appId).single(),
    "reread",
  );
  check(
    "student cannot change another student's application",
    bApp.status === "interested",
    String(bApp.status),
  );

  await a.client.from("opportunity_applications").delete().eq("user_id", b.userId);
  const stillThere = await must(
    admin.from("opportunity_applications").select("id").eq("id", rowsB.appId),
    "reread",
  );
  check("student cannot delete another student's application", stillThere.length === 1);

  const { error: forgeErr } = await a.client
    .from("opportunity_applications")
    .insert({ user_id: b.userId, opportunity_id: listing.id, status: "applied" });
  check(
    "student cannot apply in another student's name",
    !!forgeErr,
    forgeErr?.message ?? "insert succeeded",
  );

  const { error: forgeProfileErr } = await a.client
    .from("student_profiles")
    .insert({ user_id: b.userId, full_name: "Forged" });
  check(
    "student cannot create a profile for someone else",
    !!forgeProfileErr,
    forgeProfileErr?.message ?? "insert succeeded",
  );

  // ---------- reporting functions ----------
  const { data: anyUni } = await admin.from("universities").select("id").limit(1);
  if (anyUni?.[0]) {
    const { data: uniApps } = await a.client.rpc(
      "university_opportunity_applications" as never,
      { _university_id: anyUni[0].id } as never,
    );
    check(
      "student cannot list a university's student applications",
      ((uniApps as unknown[]) ?? []).length === 0,
    );
  }

  // ---------- employer ----------
  const empA = await count(employer.client, "student_profiles", "user_id", a.userId);
  check(
    "employer sees the profile of a student who applied",
    empA.n === 1,
    empA.error ?? `${empA.n} rows`,
  );
  const empB = await count(employer.client, "student_profiles", "user_id", b.userId);
  check(
    "employer cannot see the profile of a student who only saved the listing",
    empB.n === 0,
    empB.error ?? `${empB.n} rows`,
  );
  const empOwnB = await count(employer.client, "opportunity_applications", "user_id", b.userId);
  check(
    "employer cannot see a saved-only (interested) application",
    empOwnB.n === 0,
    empOwnB.error ?? `${empOwnB.n} rows`,
  );
  const empMatches = await count(employer.client, "opportunity_matches", "user_id", a.userId);
  check(
    "employer cannot see a student's match scores",
    empMatches.n === 0,
    empMatches.error ?? `${empMatches.n} rows`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    results.push({ name: "suite crashed", pass: false, detail: String(e) });
  })
  .finally(async () => {
    for (const fn of cleanup.reverse()) {
      try {
        await fn();
      } catch {
        /* ignore */
      }
    }
    const failed = results.filter((r) => !r.pass);
    console.log(`\n${results.length - failed.length}/${results.length} passed`);
    process.exit(failed.length ? 1 : 0);
  });
