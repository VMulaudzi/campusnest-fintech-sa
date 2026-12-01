// Demo: extra Ubuntu Valley University logins so every kind of user can be shown —
// general staff (staff village resident), maintenance technician, bursary funder, alumni officer,
// alumni partner, employer and a residence manager at Lowveld. Safe to re-run.
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const UNI = "f6b46457-bebc-4f94-b786-3c37c15d9cc2";
const PASSWORD = "UvuDemo2026!";
const LOWVELD = "75816038-2d35-4f05-acea-af2554481043";
const UNI_OWNED = ["fd9db995-65a1-4b93-855e-71408143c876", "e4fd8f5b-ed67-4d6b-aec7-fab4deb3028c"];
const STAFF_VILLAGE = "1e864f04-d13a-4707-a747-2c3befade0d2";
const SCIENCE_OFFICES = "ef2c5bcb-6b5d-4122-af9e-41e634180a28";
const PLUMBING = "7d5858bf-b6a4-4a1e-8eac-0f428409f908";
const ELECTRICAL = "9475f934-72c7-4e2c-aad9-31faea2be323";
const INTERNSHIP = "a70a2386-a792-4231-822b-f7de5fed24a4";
const must = <T>(r: { data: T; error: { message: string } | null }, what: string) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data; };

const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
const byEmail = (e: string) => list.users.find((u) => u.email === e);

async function ensureUser(email: string, fullName: string, roles: string[]): Promise<string> {
  let user = byEmail(email);
  if (!user) {
    const r = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: fullName } });
    if (r.error) throw r.error;
    user = r.data.user!;
  } else {
    must(await db.auth.admin.updateUserById(user.id, { password: PASSWORD, email_confirm: true, user_metadata: { ...user.user_metadata, full_name: fullName } }), `password ${email}`);
  }
  must(await db.from("profiles").upsert({ id: user.id, email, full_name: fullName, university_id: UNI, onboarded_at: new Date().toISOString() } as never), `profile ${email}`);
  // Exactly the roles listed — role-less staff must not keep a signup default.
  must(await db.from("user_roles").delete().eq("user_id", user.id), `clear roles ${email}`);
  for (const role of roles) must(await db.from("user_roles").insert({ user_id: user.id, role } as never), `role ${email}`);
  console.log("login", email, roles.join(",") || "(no app role)");
  return user.id;
}
const assign = async (userId: string, departments: string[]) =>
  must(await db.from("staff_university_assignments").upsert({ user_id: userId, university_id: UNI, departments } as never, { onConflict: "user_id" }), "assignment");

// 1. General staff member living in the staff village — reports repairs, sees only their own.
const staff = await ensureUser("uvu.staff@demo.grow-link.co.za", "Zanele Dlamini (UVU staff, demo)", []);
await assign(staff, ["staff"]);

// 2. Maintenance technician on the plumbing and electrical teams — works and closes allocated jobs.
const tech = await ensureUser("uvu.technician@demo.grow-link.co.za", "Sibusiso Mahlangu (UVU maintenance, demo)", []);
await assign(tech, ["maintenance"]);
for (const id of [PLUMBING, ELECTRICAL]) {
  const t = must(await db.from("campus_maintenance_teams").select("member_ids").eq("id", id).single(), "team") as { member_ids: string[] };
  if (!t.member_ids.includes(tech)) must(await db.from("campus_maintenance_teams").update({ member_ids: [...t.member_ids, tech] } as never).eq("id", id), "team member");
}

// Staff requests: one open in the staff village, one closed in an office (with feedback already sent).
async function staffRequest(item: string, values: Record<string, unknown>) {
  const existing = must(await db.from("campus_maintenance_issues").select("id, status").eq("reported_by", staff).eq("item_code", item).limit(1), "find") as { id: string; status: string }[];
  if (existing[0]) return existing[0];
  return must(await db.from("campus_maintenance_issues").insert({ university_id: UNI, reported_by: staff, source: "staff_report", status: "open", item_code: item, ...values } as never).select("id, status").single(), "request") as { id: string; status: string };
}
await staffRequest("stf_geyser", { facility_id: STAFF_VILLAGE, zone_type: "staff_accommodation", title: "Geyser / no hot water", trade: "plumbing", priority: "high", location_detail: "House 4", description: "No hot water since Tuesday evening." });
const office = await staffRequest("off_socket", { facility_id: SCIENCE_OFFICES, zone_type: "office", title: "Power socket dead", trade: "electrical", priority: "medium", location_detail: "Office B204", description: "Wall socket next to the desk has no power." });
if (office.status !== "resolved") {
  must(await db.from("campus_maintenance_issues").update({ status: "resolved", response_notes: "Replaced the faulty socket and tested the circuit — power restored.", cost: 320, closed_by: tech } as never).eq("id", office.id), "close office job");
}

// 3. Bursary funder — a fictional trust funding students in the university-owned residences.
const funderUser = await ensureUser("uvu.funder@demo.grow-link.co.za", "Lindiwe Sithole (Ubuntu Valley Bursary Trust, demo)", ["funder"]);
let funder = (must(await db.from("funders").select("id").eq("name", "Ubuntu Valley Bursary Trust (demo)").maybeSingle(), "funder") as { id: string } | null)?.id;
if (!funder) {
  funder = (must(await db.from("funders").insert({ name: "Ubuntu Valley Bursary Trust (demo)", funder_type: "trust", owner_user_id: funderUser, contact_person: "Lindiwe Sithole", email: "uvu.funder@demo.grow-link.co.za" } as never).select("id").single(), "funder insert") as { id: string }).id;
} else must(await db.from("funders").update({ owner_user_id: funderUser } as never).eq("id", funder), "funder owner");
const batched = new Set(((must(await db.from("pay_batch_items").select("student_id"), "batch items") as { student_id: string }[]) ?? []).map((r) => r.student_id));
const rooms = must(await db.from("rooms").select("id").in("accommodation_id", UNI_OWNED), "rooms") as { id: string }[];
const residents = must(await db.from("allocations").select("student_id").eq("status", "active").in("room_id", rooms.map((r) => r.id)), "allocations") as { student_id: string }[];
const funded = [...new Set(residents.map((r) => r.student_id))].filter((s) => !batched.has(s)).sort().slice(0, 24);
const already = new Set(((must(await db.from("bursaries").select("student_id").eq("funder_id", funder), "bursaries") as { student_id: string }[]) ?? []).map((b) => b.student_id));
const newRows = funded.filter((s) => !already.has(s)).map((student_id) => ({
  student_id, funder_id: funder, academic_year: 2026, status: "active",
  accommodation_amount: 48500, living_allowance_amount: 16500, books_amount: 5460, transport_amount: 0, total_amount: 70460,
}));
if (newRows.length) must(await db.from("bursaries").insert(newRows as never), "bursaries insert");
console.log("funder students", funded.length);
// Funders pass the eligibility check before the console opens; the demo trust is approved.
const pv = must(await db.from("partner_verifications").select("id").eq("user_id", funderUser).eq("partner_kind", "funder").maybeSingle(), "verification") as { id: string } | null;
if (!pv) must(await db.from("partner_verifications").insert({
  user_id: funderUser, partner_kind: "funder", status: "approved", organization_name: "Ubuntu Valley Bursary Trust (demo)",
  contact_person: "Lindiwe Sithole", contact_email: "uvu.funder@demo.grow-link.co.za", declaration_accepted: true,
  province: "Mpumalanga", reviewed_at: new Date().toISOString(), reviewer_notes: "UVU demo funder",
} as never), "verification insert");

// 4. Graduate & Alumni Office officer.
const officer = await ensureUser("uvu.alumni@demo.grow-link.co.za", "Kagiso Molefe (UVU Alumni Office, demo)", ["alumni_officer"]);
await assign(officer, ["student_success"]);

// 5. Alumni partner (portal login, no app role) — posts opportunities the university approves.
const partnerUser = await ensureUser("uvu.partner@demo.grow-link.co.za", "Ayanda Nkosi (Valley Hospitality Group, demo)", []);
let partner = (must(await db.from("alumni_partners").select("id").eq("university_id", UNI).eq("name", "Valley Hospitality Group (demo)").maybeSingle(), "partner") as { id: string } | null)?.id;
if (!partner) partner = (must(await db.from("alumni_partners").insert({ university_id: UNI, name: "Valley Hospitality Group (demo)", kind: "employer", industry: "Hospitality", contact_name: "Ayanda Nkosi", contact_email: "uvu.partner@demo.grow-link.co.za", is_active: true } as never).select("id").single(), "partner insert") as { id: string }).id;
must(await db.from("alumni_partner_members").upsert({ partner_id: partner, user_id: partnerUser, email: "uvu.partner@demo.grow-link.co.za", full_name: "Ayanda Nkosi" } as never, { onConflict: "partner_id,user_id" }), "partner member");

// 6. Employer on Nexus — owns the citrus internship listing; the demo student has applied.
const employerUser = await ensureUser("uvu.employer@demo.grow-link.co.za", "Pieter van Wyk (Lowveld Citrus Co-op, demo)", ["employer"]);
let employer = (must(await db.from("employer_orgs").select("id").eq("name", "Lowveld Citrus Co-op (demo)").maybeSingle(), "employer") as { id: string } | null)?.id;
if (!employer) employer = (must(await db.from("employer_orgs").insert({ name: "Lowveld Citrus Co-op (demo)", sector: "Agriculture", owner_user_id: employerUser, is_verified: true, contact_email: "uvu.employer@demo.grow-link.co.za" } as never).select("id").single(), "employer insert") as { id: string }).id;
must(await db.from("opportunities").update({ employer_id: employer } as never).eq("id", INTERNSHIP), "listing owner");
const student = byEmail("uvu.student@demo.grow-link.co.za")!.id;
const app = must(await db.from("opportunity_applications").select("id").eq("opportunity_id", INTERNSHIP).eq("user_id", student).maybeSingle(), "application") as { id: string } | null;
if (!app) must(await db.from("opportunity_applications").insert({ opportunity_id: INTERNSHIP, user_id: student, status: "applied", applied_at: new Date().toISOString() } as never), "application insert");

// 7. Residence manager on the Lowveld landlord's team (day-to-day operations, no bank or payout changes).
const manager = await ensureUser("lowveld.manager@demo.grow-link.co.za", "Mandla Zulu (Lowveld residence manager, demo)", ["accommodation_provider"]);
const owner = (must(await db.from("accommodations").select("owner_user_id").eq("id", LOWVELD).single(), "owner") as { owner_user_id: string }).owner_user_id;
const member = must(await db.from("provider_team_members").select("id").eq("owner_user_id", owner).eq("member_user_id", manager).maybeSingle(), "team") as { id: string } | null;
if (!member) must(await db.from("provider_team_members").insert({ owner_user_id: owner, member_user_id: manager, email: "lowveld.manager@demo.grow-link.co.za", full_name: "Mandla Zulu", access_level: "operations", status: "active", accepted_at: new Date().toISOString(), invited_by: owner } as never), "team insert");
// Residence managers are on the university profile only via the landlord, not the university.
must(await db.from("profiles").update({ university_id: null } as never).eq("id", manager), "manager profile");
console.log("done");
