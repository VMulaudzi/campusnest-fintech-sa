/**
 * Graduate & Alumni Office access: alumni officers manage only their own
 * institution's graduates, partners, messages and mentor suggestions, and get
 * no housing/finance powers; graduates read only messages sent to them.
 *
 * Run with:  bun run tests/alumni-office.e2e.ts
 * All fixtures are created with the service role and removed at the end.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_ANON_KEY!;
if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) throw new Error("Missing backend env vars");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const results: Array<{ name: string; pass: boolean; detail: string }> = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}
const stamp = Date.now();
const cleanup: Array<() => PromiseLike<unknown>> = [];

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function makeUser(label: string, role: string): Promise<{ userId: string; email: string; client: SupabaseClient }> {
  const email = `alumoffice-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `AlumOffice ${label}` },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("notifications").delete().eq("user_id", userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  await admin.from("user_roles").delete().eq("user_id", userId);
  await must(admin.from("user_roles").insert({ user_id: userId, role }), "role");
  const client = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, email, client };
}

async function main() {
  const uniA = await must(admin.from("universities").insert({ name: `AlumOffice Uni A ${stamp}` }).select("id").single(), "uni A");
  cleanup.push(() => admin.from("universities").delete().eq("id", uniA.id));
  const uniB = await must(admin.from("universities").insert({ name: `AlumOffice Uni B ${stamp}` }).select("id").single(), "uni B");
  cleanup.push(() => admin.from("universities").delete().eq("id", uniB.id));

  const officerA = await makeUser("officera", "alumni_officer");
  const officerB = await makeUser("officerb", "alumni_officer");
  for (const [s, u] of [[officerA, uniA.id], [officerB, uniB.id]] as const) {
    await must(admin.from("staff_university_assignments").insert({ user_id: s.userId, university_id: u }), "assignment");
    cleanup.push(() => admin.from("staff_university_assignments").delete().eq("user_id", s.userId));
  }
  const grad = await makeUser("grad", "student");
  const mentor2 = await makeUser("mentor2", "student");
  const student = await makeUser("student", "student");
  const p = await must(admin.from("student_profiles").insert({ user_id: student.userId, university_id: uniA.id, full_name: "x" }).select("id").single(), "profile");
  cleanup.push(() => admin.from("student_profiles").delete().eq("id", p.id));

  // Officer A runs their own office.
  const up = await officerA.client.from("alumni").insert([
    { university_id: uniA.id, full_name: "Grad One", email: grad.email, source: "upload", field_of_study: "Civil Engineering", graduation_year: 2024 },
    { university_id: uniA.id, full_name: "Mentor Two", email: mentor2.email, source: "upload", field_of_study: "Civil Engineering", graduation_year: 2020 },
    { university_id: uniA.id, full_name: "Offline Three", email: `offline-${stamp}@grow-link-test.local`, source: "upload", graduation_year: 2024 },
  ]);
  check("alumni officer uploads their institution's graduates", !up.error, up.error?.message ?? "");
  const bRec = await must(admin.from("alumni").insert({ university_id: uniB.id, full_name: "B Grad", source: "upload" }).select("id").single(), "B grad");

  const seeB = await officerA.client.from("alumni").select("id").eq("university_id", uniB.id);
  check("alumni officer cannot see another institution's graduates", (seeB.data ?? []).length === 0, `${seeB.data?.length ?? 0} rows`);

  const housing = await officerA.client.rpc("can_manage_university", { _university_id: uniA.id });
  check("alumni officer gets no housing or finance powers", housing.data === false, String(housing.data));
  const office = await officerA.client.rpc("can_manage_alumni", { _university_id: uniA.id });
  check("alumni officer manages their own alumni office", office.data === true, String(office.data));

  // Graduates join and turn on mentoring.
  await must(grad.client.rpc("claim_my_alumni_records"), "grad claim");
  await must(mentor2.client.rpc("claim_my_alumni_records"), "mentor claim");
  const gradRec = await must(admin.from("alumni").select("id").eq("university_id", uniA.id).eq("full_name", "Grad One").single(), "grad rec");
  const m2Rec = await must(admin.from("alumni").select("id").eq("university_id", uniA.id).eq("full_name", "Mentor Two").single(), "m2 rec");
  await must(grad.client.from("alumni").update({ open_to_mentor: true, mentor_topics: ["Career advice"] }).eq("id", gradRec.id).select("id"), "grad mentor");
  await must(mentor2.client.from("alumni").update({ open_to_mentor: true, mentor_topics: ["Getting into my industry"], industry: "Construction" }).eq("id", m2Rec.id).select("id"), "m2 mentor");

  // Partners
  const partner = await officerA.client.from("alumni_partners").insert({ university_id: uniA.id, name: `Acme Build ${stamp}`, kind: "employer" }).select("id").single();
  check("alumni officer adds a partner", !partner.error, partner.error?.message ?? "");
  const partnerB = await officerA.client.from("alumni_partners").insert({ university_id: uniB.id, name: `Sneaky ${stamp}`, kind: "employer" });
  check("alumni officer cannot add partners for another institution", !!partnerB.error);
  const seePartner = await officerB.client.from("alumni_partners").select("id").eq("id", partner.data!.id);
  check("another institution's office cannot see the partner", (seePartner.data ?? []).length === 0);
  const studentPartner = await student.client.from("alumni_partners").select("id").eq("id", partner.data!.id);
  check("students cannot see the partner list", (studentPartner.data ?? []).length === 0);

  const link = await officerA.client.from("alumni_partner_links").insert({ partner_id: partner.data!.id, alumni_id: gradRec.id, university_id: uniA.id, relationship: "employed" });
  check("alumni officer links a graduate to a partner", !link.error, link.error?.message ?? "");
  const crossLink = await officerA.client.from("alumni_partner_links").insert({ partner_id: partner.data!.id, alumni_id: bRec.id, university_id: uniA.id });
  check("graduates from another institution cannot be linked", !!crossLink.error);

  // Partner opportunity goes live on Nexus.
  const opp = await officerA.client.from("opportunities").insert({
    type: "internship", title: `Acme internship ${stamp}`, provider_org: "Acme", source: "admin", is_active: true,
    posted_by: officerA.userId, alumni_partner_id: partner.data!.id, application_url: "https://example.com/acme/internship-1",
  }).select("id").single();
  if (opp.data) cleanup.push(() => admin.from("opportunities").delete().eq("id", opp.data!.id));
  check("alumni officer posts a partner opportunity", !opp.error, opp.error?.message ?? "");
  const loose = await officerA.client.from("opportunities").insert({
    type: "job", title: `No partner ${stamp}`, provider_org: "X", source: "admin", is_active: true, posted_by: officerA.userId,
  }).select("id");
  if (loose.data?.length) cleanup.push(() => admin.from("opportunities").delete().eq("id", loose.data![0].id));
  check("alumni officer cannot post general Nexus listings", !!loose.error);
  const otherOffice = await officerB.client.from("opportunities").update({ is_active: false }).eq("id", opp.data?.id ?? "").select("id");
  check("another office cannot change the partner opportunity", (otherOffice.data ?? []).length === 0);

  // Messages
  const audB = await officerA.client.rpc("alumni_audience", { _university_id: uniB.id, _audience: {} });
  check("alumni officer cannot list another institution's audience", !!audB.error);
  const aud = await must(officerA.client.rpc("alumni_audience", { _university_id: uniA.id, _audience: { year_from: 2024, year_to: 2024 } }), "audience");
  const audRows = aud as Array<{ full_name: string; can_notify: boolean }>;
  check("class-of-2024 audience includes the two 2024 graduates", audRows.length === 2, audRows.map((r) => r.full_name).join(","));
  check("only graduates who joined are notified", audRows.filter((r) => r.can_notify).length === 1);

  const sent = await officerA.client.rpc("send_alumni_message", {
    _university_id: uniA.id, _kind: "event", _subject: "Reunion", _body: "Join us for the 2024 class reunion.", _link_url: "", _audience: { year_from: 2024, year_to: 2024 },
  });
  check("alumni officer sends a message", !sent.error && (sent.data as { notified: number })?.notified === 1, sent.error?.message ?? JSON.stringify(sent.data));
  const msgId = (sent.data as { message_id: string } | null)?.message_id ?? "";
  const gradMsg = await grad.client.from("alumni_messages").select("id").eq("id", msgId);
  check("the graduate reads the message sent to them", (gradMsg.data ?? []).length === 1);
  const m2Msg = await mentor2.client.from("alumni_messages").select("id").eq("id", msgId);
  check("a graduate outside the audience cannot read it", (m2Msg.data ?? []).length === 0);
  const officerBMsg = await officerB.client.from("alumni_messages").select("id").eq("id", msgId);
  check("another institution's office cannot read it", (officerBMsg.data ?? []).length === 0);
  const sendB = await officerB.client.rpc("send_alumni_message", {
    _university_id: uniA.id, _kind: "news", _subject: "Hello", _body: "Spam from another office", _link_url: "", _audience: {},
  });
  check("another office cannot message these alumni", !!sendB.error);

  // Mentor matching
  const reqId = await must(
    student.client.rpc("request_alumni_mentor", { _alumni_id: gradRec.id, _topic: "Getting into my industry", _message: "I study civil engineering, please guide me" }),
    "request",
  );
  await must(grad.client.rpc("respond_mentorship_request", { _request_id: reqId as string, _accept: false, _reply: "Too busy" }), "decline");
  const sB = await officerB.client.rpc("suggest_alumni_mentor", { _request_id: reqId as string, _alumni_id: m2Rec.id, _note: "" });
  check("another office cannot suggest mentors", !!sB.error);
  const sA = await officerA.client.rpc("suggest_alumni_mentor", { _request_id: reqId as string, _alumni_id: m2Rec.id, _note: "Ask Mentor Two" });
  check("alumni officer suggests another mentor", !sA.error, sA.error?.message ?? "");
  const notes = await must(student.client.from("notifications").select("event_type, body").eq("user_id", student.userId).eq("event_type", "alumni_mentor_suggestion"), "notes");
  check("the student is told about the suggested mentor", (notes as Array<{ body: string }>).some((n) => n.body.includes("Mentor Two")));
  const again = await officerA.client.rpc("suggest_alumni_mentor", { _request_id: reqId as string, _alumni_id: m2Rec.id, _note: "" });
  check("the same mentor cannot be suggested twice", !!again.error);
  const noContact = (notes as Array<{ body: string }>).every((n) => !n.body.includes(mentor2.email));
  check("the suggestion never reveals the mentor's email", noContact);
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
