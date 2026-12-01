/**
 * University and partner opportunities in the Graduate & Alumni Office:
 * the office posts its own university's opportunities live; partner logins
 * submit posts that stay hidden until the office approves them, and can never
 * publish, approve, or touch another partner's or university's posts.
 *
 * Run with:  bun run tests/alumni-partner-opportunities.e2e.ts
 * All fixtures are created with the service role and removed at the end.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_ANON_KEY!;
if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) throw new Error("Missing backend env vars");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const results: Array<{ name: string; pass: boolean }> = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}
const stamp = Date.now();
const cleanup: Array<() => PromiseLike<unknown>> = [];

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function makeUser(label: string, role: string | null) {
  const email = `partneropp-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  await admin.from("user_roles").delete().eq("user_id", userId);
  if (role) await must(admin.from("user_roles").insert({ user_id: userId, role }), "role");
  const client: SupabaseClient = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, email, client };
}

async function main() {
  const uniA = await must(admin.from("universities").insert({ name: `PartnerOpp Uni A ${stamp}` }).select("id").single(), "uni A");
  cleanup.push(() => admin.from("universities").delete().eq("id", uniA.id));
  const uniB = await must(admin.from("universities").insert({ name: `PartnerOpp Uni B ${stamp}` }).select("id").single(), "uni B");
  cleanup.push(() => admin.from("universities").delete().eq("id", uniB.id));

  const officerA = await makeUser("officera", "alumni_officer");
  const officerB = await makeUser("officerb", "alumni_officer");
  for (const [s, u] of [[officerA, uniA.id], [officerB, uniB.id]] as const) {
    await must(admin.from("staff_university_assignments").insert({ user_id: s.userId, university_id: u }), "assignment");
    cleanup.push(() => admin.from("staff_university_assignments").delete().eq("user_id", s.userId));
  }
  const partnerUser = await makeUser("partner", null);
  const otherPartnerUser = await makeUser("other", null);
  const student = await makeUser("student", "student");

  const acme = await must(admin.from("alumni_partners").insert({ university_id: uniA.id, name: `Acme ${stamp}` }).select("id").single(), "acme");
  const rival = await must(admin.from("alumni_partners").insert({ university_id: uniA.id, name: `Rival ${stamp}` }).select("id").single(), "rival");
  cleanup.push(() => admin.from("alumni_partners").delete().in("id", [acme.id, rival.id]));

  // Office gives the Acme contact a login.
  const give = await officerA.client.from("alumni_partner_members").insert({ partner_id: acme.id, user_id: partnerUser.userId, email: partnerUser.email });
  check("alumni office gives a partner contact a login", !give.error, give.error?.message ?? "");
  const giveB = await officerB.client.from("alumni_partner_members").insert({ partner_id: acme.id, user_id: otherPartnerUser.userId, email: otherPartnerUser.email });
  check("another university's office cannot add logins to this partner", !!giveB.error);
  await must(admin.from("alumni_partner_members").insert({ partner_id: rival.id, user_id: otherPartnerUser.userId, email: otherPartnerUser.email }), "rival member");

  // University posts its own opportunity, live straight away.
  const uniPost = await officerA.client.from("opportunities").insert({
    type: "internship", title: `Uni A research internship ${stamp}`, provider_org: "Uni A", source: "admin", is_active: true,
    posted_by: officerA.userId, university_id: uniA.id, application_url: "https://uni-a.ac.za/jobs/1",
  }).select("id, is_active").single();
  if (uniPost.data) cleanup.push(() => admin.from("opportunities").delete().eq("id", uniPost.data!.id));
  check("university posts its own opportunity live", !uniPost.error && uniPost.data?.is_active === true, uniPost.error?.message ?? "");
  const uniPostB = await officerA.client.from("opportunities").insert({
    type: "job", title: `Fake for B ${stamp}`, provider_org: "B", source: "admin", is_active: true, posted_by: officerA.userId, university_id: uniB.id,
  }).select("id");
  if (uniPostB.data?.length) cleanup.push(() => admin.from("opportunities").delete().eq("id", uniPostB.data![0].id));
  check("office cannot post as another university", !!uniPostB.error);
  const editByB = await officerB.client.from("opportunities").update({ is_active: false }).eq("id", uniPost.data?.id ?? "").select("id");
  check("another university's office cannot change it", (editByB.data ?? []).length === 0);
  const studentSees = await student.client.from("opportunities").select("id").eq("id", uniPost.data?.id ?? "");
  check("students see the live university opportunity", (studentSees.data ?? []).length === 1);

  // Partner tries to publish directly.
  const direct = await partnerUser.client.from("opportunities").insert({
    type: "job", title: `Direct live ${stamp}`, provider_org: "Acme", source: "employer", is_active: true, review_status: "pending",
    posted_by: partnerUser.userId, alumni_partner_id: acme.id, application_url: "https://acme.co.za/jobs/x",
  }).select("id, is_active");
  if (direct.data?.length) cleanup.push(() => admin.from("opportunities").delete().eq("id", direct.data![0].id));
  check("partner cannot publish a post live (it is kept hidden for approval)", !!direct.error || direct.data?.[0]?.is_active === false);
  const directLive = await partnerUser.client.from("opportunities").insert({
    type: "job", title: `Direct no review ${stamp}`, provider_org: "Acme", source: "employer", is_active: true,
    posted_by: partnerUser.userId, alumni_partner_id: acme.id,
  }).select("id");
  if (directLive.data?.length) cleanup.push(() => admin.from("opportunities").delete().eq("id", directLive.data![0].id));
  check("partner cannot skip the approval step", !!directLive.error);
  const preApproved = await partnerUser.client.from("opportunities").insert({
    type: "job", title: `Pre-approved ${stamp}`, provider_org: "Acme", source: "employer", is_active: false, review_status: "approved",
    posted_by: partnerUser.userId, alumni_partner_id: acme.id,
  }).select("id");
  if (preApproved.data?.length) cleanup.push(() => admin.from("opportunities").delete().eq("id", preApproved.data![0].id));
  check("partner cannot mark their own post approved", !!preApproved.error);
  const forRival = await partnerUser.client.from("opportunities").insert({
    type: "job", title: `For rival ${stamp}`, provider_org: "Rival", source: "employer", is_active: false, review_status: "pending",
    posted_by: partnerUser.userId, alumni_partner_id: rival.id,
  }).select("id");
  if (forRival.data?.length) cleanup.push(() => admin.from("opportunities").delete().eq("id", forRival.data![0].id));
  check("partner cannot post for another partner", !!forRival.error);

  // Partner submits properly.
  const sub = await partnerUser.client.from("opportunities").insert({
    type: "learnership", title: `Acme learnership ${stamp}`, provider_org: "Acme", source: "employer", is_active: false, review_status: "pending",
    posted_by: partnerUser.userId, alumni_partner_id: acme.id, application_url: "https://acme.co.za/jobs/learnership-7",
  }).select("id").single();
  if (sub.data) cleanup.push(() => admin.from("opportunities").delete().eq("id", sub.data!.id));
  check("partner submits an opportunity for approval", !sub.error, sub.error?.message ?? "");
  const subId = sub.data?.id ?? "";

  const studentPending = await student.client.from("opportunities").select("id").eq("id", subId);
  check("students cannot see a post waiting for approval", (studentPending.data ?? []).length === 0);
  const anonPending = await anon.from("opportunities").select("id").eq("id", subId);
  check("the public cannot see a post waiting for approval", (anonPending.data ?? []).length === 0);
  const rivalSees = await otherPartnerUser.client.from("opportunities").select("id").eq("id", subId);
  check("another partner cannot see the submission", (rivalSees.data ?? []).length === 0);
  const officeBSees = await officerB.client.from("opportunities").select("id").eq("id", subId);
  check("another university's office cannot see the submission", (officeBSees.data ?? []).length === 0);
  const selfApprove = await partnerUser.client.from("opportunities").update({ review_status: "approved", is_active: true }).eq("id", subId).select("id");
  check("partner cannot approve their own submission", !!selfApprove.error || (selfApprove.data ?? []).length === 0);
  const sneakLive = await officerA.client.from("opportunities").update({ is_active: true }).eq("id", subId).select("is_active").single();
  check("a pending post stays hidden even if switched on without approval", sneakLive.data?.is_active === false, JSON.stringify(sneakLive.data));

  // Office rejects with a reason; partner fixes and resubmits.
  await must(officerA.client.from("opportunities").update({ review_status: "rejected", review_note: "Use the learnership page link" }).eq("id", subId).select("id"), "reject");
  const seenRejected = await must(partnerUser.client.from("opportunities").select("review_status, review_note, reviewed_by").eq("id", subId).single(), "partner sees rejection");
  check("partner sees the rejection and reason", seenRejected.review_status === "rejected" && seenRejected.review_note === "Use the learnership page link");
  check("the rejection records who reviewed it", seenRejected.reviewed_by === officerA.userId);
  const resend = await partnerUser.client.from("opportunities").update({ review_status: "pending", is_active: false, application_url: "https://acme.co.za/jobs/learnership-7/apply" }).eq("id", subId).select("id");
  check("partner fixes and resends a rejected post", !resend.error && (resend.data ?? []).length === 1, resend.error?.message ?? "");

  // Office approves; it goes live.
  await must(officerA.client.from("opportunities").update({ review_status: "approved", review_note: null, is_active: true }).eq("id", subId).select("id"), "approve");
  const studentLive = await student.client.from("opportunities").select("id").eq("id", subId);
  check("students see the post once the university approves it", (studentLive.data ?? []).length === 1);
  const editLive = await partnerUser.client.from("opportunities").update({ title: "Changed after approval", review_status: "pending", is_active: false }).eq("id", subId).select("id");
  check("partner cannot change a post after approval", (editLive.data ?? []).length === 0);

  // Removing the login removes posting rights.
  await must(officerA.client.from("alumni_partner_members").delete().eq("partner_id", acme.id).eq("user_id", partnerUser.userId).select("id"), "remove login");
  const after = await partnerUser.client.from("opportunities").insert({
    type: "job", title: `After removal ${stamp}`, provider_org: "Acme", source: "employer", is_active: false, review_status: "pending",
    posted_by: partnerUser.userId, alumni_partner_id: acme.id,
  }).select("id");
  if (after.data?.length) cleanup.push(() => admin.from("opportunities").delete().eq("id", after.data![0].id));
  check("a removed partner login can no longer post", !!after.error);

  // Employers outside the alumni office cannot pass posts off as a university's or partner's.
  const employer = await makeUser("employer", "employer");
  const org = await must(admin.from("employer_orgs").insert({ name: `Emp ${stamp}`, owner_user_id: employer.userId, is_verified: true }).select("id").single(), "org");
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", org.id));
  cleanup.push(() => admin.from("opportunities").delete().eq("employer_id", org.id));
  const base = { type: "job", title: `Emp ${stamp}`, provider_org: "Emp", source: "employer", is_active: true, posted_by: employer.userId, employer_id: org.id };
  const asUni = await employer.client.from("opportunities").insert({ ...base, university_id: uniA.id }).select("id");
  check("an employer cannot post as a university", !!asUni.error);
  const asPartner = await employer.client.from("opportunities").insert({ ...base, alumni_partner_id: acme.id }).select("id");
  check("an employer cannot post as an alumni partner", !!asPartner.error);
  const own = await must(employer.client.from("opportunities").insert({ ...base, review_status: "approved", review_note: "ok" }).select("id, review_status").single(), "employer post");
  check("an employer cannot stamp their own post as approved", own.review_status === null, JSON.stringify(own));
  const relabel = await employer.client.from("opportunities").update({ university_id: uniA.id }).eq("id", own.id).select("id");
  check("an employer cannot relabel a post as a university's later", !!relabel.error || (relabel.data ?? []).length === 0);
}

try {
  await main();
} catch (e) {
  check("test run completed", false, e instanceof Error ? e.message : String(e));
} finally {
  for (const fn of cleanup.reverse()) {
    try { await fn(); } catch { /* best effort */ }
  }
  await admin.from("opportunities").delete().like("title", `%${stamp}%`);
}
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
