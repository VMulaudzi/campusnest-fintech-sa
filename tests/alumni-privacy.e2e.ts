/**
 * Nexus alumni privacy: university staff see only their own institution's
 * alumni; graduates link to an uploaded record only with the matching verified
 * email and cannot move or relabel it; students find mentors only from their
 * own university and never see a mentor's contact details until the mentor
 * accepts; alumni job posts stay hidden until the graduate's university approves.
 *
 * Run with:  bun run tests/alumni-privacy.e2e.ts
 * All fixtures are created with the service role and removed at the end.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_ANON_KEY!;
if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) throw new Error("Missing backend env vars");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const results: Array<{ name: string; pass: boolean; detail: string }> = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}
const stamp = Date.now();
const cleanup: Array<() => PromiseLike<unknown>> = [];

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function makeUser(
  label: string,
  role: string,
): Promise<{ userId: string; email: string; client: SupabaseClient }> {
  const email = `alumpriv-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `AlumPriv ${label}` },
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
  return { userId, email, client };
}

async function main() {
  const uniA = await must(
    admin
      .from("universities")
      .insert({ name: `AlumPriv Uni A ${stamp}` })
      .select("id")
      .single(),
    "uni A",
  );
  cleanup.push(() => admin.from("universities").delete().eq("id", uniA.id));
  const uniB = await must(
    admin
      .from("universities")
      .insert({ name: `AlumPriv Uni B ${stamp}` })
      .select("id")
      .single(),
    "uni B",
  );
  cleanup.push(() => admin.from("universities").delete().eq("id", uniB.id));

  const staffA = await makeUser("staffa", "university_staff");
  const staffB = await makeUser("staffb", "university_staff");
  for (const [s, u] of [
    [staffA, uniA.id],
    [staffB, uniB.id],
  ] as const) {
    await must(
      admin.from("staff_university_assignments").insert({ user_id: s.userId, university_id: u }),
      "assignment",
    );
    cleanup.push(() => admin.from("staff_university_assignments").delete().eq("user_id", s.userId));
  }
  const grad = await makeUser("grad", "student");
  const studentA = await makeUser("studa", "student");
  const studentB = await makeUser("studb", "student");
  for (const [s, u] of [
    [studentA, uniA.id],
    [studentB, uniB.id],
  ] as const) {
    const p = await must(
      admin
        .from("student_profiles")
        .insert({ user_id: s.userId, university_id: u, full_name: "x" })
        .select("id")
        .single(),
      "profile",
    );
    cleanup.push(() => admin.from("student_profiles").delete().eq("id", p.id));
  }

  // Staff A uploads two graduates: one is our graduate, the other belongs to someone else.
  const { error: upErr } = await staffA.client.from("alumni").insert([
    {
      university_id: uniA.id,
      full_name: "Grad Person",
      email: grad.email,
      phone: "+27820001111",
      source: "upload",
      notes: "staff-only",
    },
    {
      university_id: uniA.id,
      full_name: "Other Person",
      email: `someone-else-${stamp}@grow-link-test.local`,
      source: "upload",
    },
  ]);
  check("university staff can upload their own alumni", !upErr, upErr?.message ?? "");
  // Anyone outside the university can at most self-register, which stays unconfirmed.
  await staffB.client
    .from("alumni")
    .insert({ university_id: uniA.id, full_name: "Intruder", source: "upload", verified: true });
  const intruder = await admin
    .from("alumni")
    .select("source, verified, user_id")
    .eq("university_id", uniA.id)
    .eq("full_name", "Intruder")
    .maybeSingle();
  check(
    "outsiders cannot upload alumni to another university (only an unconfirmed self-registration)",
    !intruder.data ||
      (intruder.data.source === "self" &&
        intruder.data.verified === false &&
        intruder.data.user_id === staffB.userId),
    JSON.stringify(intruder.data),
  );

  const seenB = await staffB.client
    .from("alumni")
    .select("id")
    .eq("university_id", uniA.id)
    .or(`user_id.is.null,user_id.neq.${staffB.userId}`);
  check(
    "staff of another university see none of these alumni",
    (seenB.data ?? []).length === 0,
    `${seenB.data?.length ?? 0} rows`,
  );
  const seenA = await staffA.client
    .from("alumni")
    .select("id")
    .eq("university_id", uniA.id)
    .neq("full_name", "Intruder");
  check(
    "staff see their own university's alumni",
    (seenA.data ?? []).length === 2,
    `${seenA.data?.length ?? 0} rows`,
  );

  const studentDirect = await studentA.client
    .from("alumni")
    .select("id")
    .eq("university_id", uniA.id);
  check(
    "a student cannot read the alumni list directly",
    (studentDirect.data ?? []).length === 0,
    `${studentDirect.data?.length ?? 0} rows`,
  );

  // Graduate claims only the record carrying their verified email.
  const claimed = await grad.client.rpc("claim_my_alumni_records");
  check(
    "graduate links exactly their own uploaded record",
    claimed.data === 1,
    `${claimed.data} ${claimed.error?.message ?? ""}`,
  );
  const mine = await must(
    grad.client
      .from("alumni")
      .select("id, university_id, notes, full_name")
      .eq("user_id", grad.userId),
    "own record",
  );
  check(
    "graduate sees only their own record",
    mine.length === 1 && mine[0].full_name === "Grad Person",
    `${mine.length} rows`,
  );
  const rec = mine[0];

  const other = await admin
    .from("alumni")
    .select("id")
    .eq("full_name", "Other Person")
    .eq("university_id", uniA.id)
    .single();
  const steal = await grad.client
    .from("alumni")
    .update({ user_id: grad.userId })
    .eq("id", other.data!.id)
    .select("id");
  const otherAfter = await admin.from("alumni").select("user_id").eq("id", other.data!.id).single();
  check(
    "graduate cannot take over someone else's record",
    !otherAfter.data?.user_id,
    `rows=${steal.data?.length ?? 0}`,
  );

  await grad.client
    .from("alumni")
    .update({
      university_id: uniB.id,
      notes: "hacked",
      employment_status: "employed",
      open_to_mentor: true,
      mentor_topics: ["Career advice"],
    })
    .eq("id", rec.id);
  const after = await must(
    admin
      .from("alumni")
      .select("university_id, notes, employment_status, open_to_mentor")
      .eq("id", rec.id)
      .single(),
    "after update",
  );
  check(
    "graduate cannot move their record to another university",
    after.university_id === uniA.id,
    after.university_id,
  );
  check("graduate cannot change staff notes", after.notes === "staff-only", String(after.notes));
  check(
    "graduate can update their own career details",
    after.employment_status === "employed" && after.open_to_mentor,
    after.employment_status,
  );

  // Mentors are visible only to students of the same university, without contact details.
  const mentorsA = await must(studentA.client.rpc("list_alumni_mentors"), "mentors A");
  const listed = (mentorsA as Array<Record<string, unknown>>).find((m) => m.id === rec.id);
  check("same-university student finds the mentor", !!listed);
  check(
    "mentor list never includes email or phone",
    !!listed && !("email" in listed) && !("phone" in listed),
  );
  const mentorsB = await must(studentB.client.rpc("list_alumni_mentors"), "mentors B");
  check(
    "student from another university cannot see the mentor",
    !(mentorsB as Array<{ id: string }>).some((m) => m.id === rec.id),
  );
  const badReq = await studentB.client.rpc("request_alumni_mentor", {
    _alumni_id: rec.id,
    _topic: "",
    _message: "Please mentor me on my career",
  });
  check("student from another university cannot request this mentor", !!badReq.error);

  const reqId = await must(
    studentA.client.rpc("request_alumni_mentor", {
      _alumni_id: rec.id,
      _topic: "Career advice",
      _message: "Please mentor me on my career path",
    }),
    "request",
  );
  const before = await must(
    studentA.client
      .from("alumni_mentorship_requests")
      .select("mentor_contact")
      .eq("id", reqId as string)
      .single(),
    "req before",
  );
  check("student sees no mentor contact before acceptance", !before.mentor_contact);
  const staffBReq = await staffB.client
    .from("alumni_mentorship_requests")
    .select("id")
    .eq("id", reqId as string);
  check("other university staff cannot see the request", (staffBReq.data ?? []).length === 0);
  const sneaky = await studentB.client.rpc("respond_mentorship_request", {
    _request_id: reqId as string,
    _accept: true,
    _reply: "hi",
  });
  check("only the mentor can answer a request", !!sneaky.error);
  await must(
    grad.client.rpc("respond_mentorship_request", {
      _request_id: reqId as string,
      _accept: true,
      _reply: "Happy to help",
    }),
    "accept",
  );
  const accepted = await must(
    studentA.client
      .from("alumni_mentorship_requests")
      .select("status, mentor_contact")
      .eq("id", reqId as string)
      .single(),
    "req after",
  );
  check(
    "student receives mentor contact once accepted",
    accepted.status === "accepted" && !!accepted.mentor_contact?.includes(grad.email),
  );

  // Job posts: hidden until approved by the graduate's university.
  const live = await grad.client.from("opportunities").insert({
    type: "job",
    title: "Live now",
    provider_org: "Acme",
    source: "alumni",
    is_active: true,
    posted_by: grad.userId,
    alumni_id: rec.id,
  });
  check("graduate cannot publish a job without approval", !!live.error);
  const post = await must(
    grad.client
      .from("opportunities")
      .insert({
        type: "job",
        title: `AlumPriv job ${stamp}`,
        provider_org: "Acme",
        description: "A good job for new graduates in our team.",
        source: "alumni",
        is_active: false,
        posted_by: grad.userId,
        alumni_id: rec.id,
      })
      .select("id")
      .single(),
    "job post",
  );
  cleanup.push(() => admin.from("opportunities").delete().eq("id", post.id));
  const hidden = await studentA.client.from("opportunities").select("id").eq("id", post.id);
  check("students cannot see a pending alumni job post", (hidden.data ?? []).length === 0);
  const selfApprove = await grad.client
    .from("opportunities")
    .update({ is_active: true })
    .eq("id", post.id)
    .select("id");
  const stillHidden = await admin
    .from("opportunities")
    .select("is_active")
    .eq("id", post.id)
    .single();
  check(
    "graduate cannot approve their own post",
    stillHidden.data?.is_active === false,
    `rows=${selfApprove.data?.length ?? 0}`,
  );
  const wrongStaff = await staffB.client
    .from("opportunities")
    .update({ is_active: true })
    .eq("id", post.id)
    .select("id");
  check("another university's staff cannot approve the post", (wrongStaff.data ?? []).length === 0);
  await must(
    staffA.client.from("opportunities").update({ is_active: true }).eq("id", post.id).select("id"),
    "approve",
  );
  const visible = await studentA.client.from("opportunities").select("id").eq("id", post.id);
  check("approved alumni post becomes visible to students", (visible.data ?? []).length === 1);

  // Events reach only alumni of that university.
  const ev = await must(
    staffA.client
      .from("alumni_events")
      .insert({ university_id: uniA.id, title: "Reunion", is_published: true })
      .select("id")
      .single(),
    "event",
  );
  const gradEv = await grad.client.from("alumni_events").select("id").eq("id", ev.id);
  check("alumni see their university's published events", (gradEv.data ?? []).length === 1);
  const staffBEv = await staffB.client.from("alumni_events").select("id").eq("id", ev.id);
  check(
    "an unconfirmed self-registration cannot see the university's events",
    (staffBEv.data ?? []).length === 0,
  );

  // Self-registered graduates are hidden as mentors until the university confirms them.
  const selfGrad = await makeUser("selfgrad", "student");
  const selfRec = await must(
    selfGrad.client
      .from("alumni")
      .insert({
        university_id: uniA.id,
        user_id: selfGrad.userId,
        source: "self",
        full_name: "Self Grad",
        verified: true,
      })
      .select("id, verified")
      .single(),
    "self register",
  );
  check("self-registered graduate starts unconfirmed", selfRec.verified === false);
  await selfGrad.client
    .from("alumni")
    .update({ open_to_mentor: true, mentor_topics: ["Career advice"], verified: true })
    .eq("id", selfRec.id);
  const selfAfter = await must(
    admin.from("alumni").select("verified").eq("id", selfRec.id).single(),
    "self after",
  );
  check("graduate cannot confirm themselves", selfAfter.verified === false);
  const m1 = (await must(studentA.client.rpc("list_alumni_mentors"), "m1")) as Array<{
    id: string;
  }>;
  check("unconfirmed graduate is not listed as a mentor", !m1.some((m) => m.id === selfRec.id));
  const badJob = await selfGrad.client.from("opportunities").insert({
    type: "job",
    title: "Unconfirmed post",
    provider_org: "Acme",
    source: "alumni",
    is_active: false,
    posted_by: selfGrad.userId,
    alumni_id: selfRec.id,
  });
  check("unconfirmed graduate cannot post jobs", !!badJob.error);
  await must(
    staffA.client.from("alumni").update({ verified: true }).eq("id", selfRec.id).select("id"),
    "confirm",
  );
  const m2 = (await must(studentA.client.rpc("list_alumni_mentors"), "m2")) as Array<{
    id: string;
  }>;
  check(
    "confirmed graduate appears as a mentor",
    m2.some((m) => m.id === selfRec.id),
  );
  const ev2 = await selfGrad.client.from("alumni_events").select("id").eq("id", ev.id);
  check("confirmed graduate sees the university's events", (ev2.data ?? []).length === 1);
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
