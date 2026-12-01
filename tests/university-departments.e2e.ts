/**
 * University staff see only their own department's data.
 *
 * - Housing: residences, rooms, housing maintenance. No Pay batches, no campus maintenance.
 * - Finance: Pay batches and funding; residence names for payments, but no rooms or housing maintenance.
 * - Facilities: campus maintenance for institutional buildings only. No residences, students or Pay.
 * - Student success: alumni office. No residences, Pay or campus maintenance.
 *
 * Run with:  bun tests/university-departments.e2e.ts
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
let failed = 0;
const check = (name: string, pass: boolean, detail = "") => { if (!pass) failed++; console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`); };
const cleanup: Array<() => PromiseLike<unknown>> = [];
const stamp = Date.now();
async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p; if (error) throw new Error(`${what}: ${error.message}`); return data;
}

try {
const uni = await must(admin.from("universities").insert({ name: `Dept Test University ${stamp}`, short_code: `DT${stamp % 10000}` } as never).select("id").single(), "uni") as { id: string };
cleanup.push(() => admin.from("universities").delete().eq("id", uni.id));
const campus = await must(admin.from("campuses").insert({ name: `Dept Test Campus ${stamp}`, institution: "Dept Test University", university_id: uni.id } as never).select("id").single(), "campus") as { id: string };
cleanup.unshift(() => admin.from("campuses").delete().eq("id", campus.id));
const acc = await must(admin.from("accommodations").insert({ name: `Dept Test Residence ${stamp}`, campus_id: campus.id } as never).select("id").single(), "residence") as { id: string };
cleanup.unshift(() => admin.from("accommodations").delete().eq("id", acc.id));
const room = await must(admin.from("rooms").insert({ accommodation_id: acc.id, room_number: "T1", capacity: 1 } as never).select("id").single(), "room") as { id: string };
cleanup.unshift(() => admin.from("rooms").delete().eq("id", room.id));
const batch = await must(admin.from("pay_batches").insert({ university_id: uni.id, reference: `DEPT-${stamp}`, period_month: "2026-11-01" } as never).select("id").single(), "batch") as { id: string };
cleanup.unshift(() => admin.from("pay_batches").delete().eq("id", batch.id));
const issue = await must(admin.from("campus_maintenance_issues").insert({ university_id: uni.id, zone_type: "office", item_code: "off_socket", title: "Power socket dead" } as never).select("id").single(), "campus issue") as { id: string };
cleanup.unshift(() => admin.from("campus_maintenance_issues").delete().eq("id", issue.id));

async function staff(dept: string): Promise<SupabaseClient> {
  const email = `uni-dept-${dept}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const uid = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(uid));
  cleanup.unshift(() => admin.from("user_roles").delete().eq("user_id", uid));
  cleanup.unshift(() => admin.from("staff_university_assignments").delete().eq("user_id", uid));
  await admin.from("user_roles").delete().eq("user_id", uid);
  await must(admin.from("user_roles").insert({ user_id: uid, role: "university_staff" } as never), "role");
  await must(admin.from("staff_university_assignments").insert({ user_id: uid, university_id: uni.id, departments: [dept] } as never), "assignment");
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return c;
}
var sees = async (c: SupabaseClient, table: string, id: string) => ((await c.from(table).select("id").eq("id", id)).data ?? []).length === 1;

{
  const housing = await staff("housing");
  const finance = await staff("finance");
  const facilities = await staff("facilities");
  const success = await staff("student_success");

  check("housing sees its residence", await sees(housing, "accommodations", acc.id));
  check("housing sees rooms", await sees(housing, "rooms", room.id));
  check("housing does not see Pay batches", !(await sees(housing, "pay_batches", batch.id)));
  check("housing does not see campus maintenance", !(await sees(housing, "campus_maintenance_issues", issue.id)));

  check("finance sees Pay batches", await sees(finance, "pay_batches", batch.id));
  check("finance sees residence names for payments", await sees(finance, "accommodations", acc.id));
  check("finance does not see rooms", !(await sees(finance, "rooms", room.id)));
  check("finance does not see campus maintenance", !(await sees(finance, "campus_maintenance_issues", issue.id)));

  check("facilities sees campus maintenance", await sees(facilities, "campus_maintenance_issues", issue.id));
  check("facilities does not see residences", !(await sees(facilities, "accommodations", acc.id)));
  check("facilities does not see rooms", !(await sees(facilities, "rooms", room.id)));
  check("facilities does not see Pay batches", !(await sees(facilities, "pay_batches", batch.id)));
  const facIns = await facilities.from("campus_maintenance_issues").insert({ university_id: uni.id, zone_type: "library", item_code: "lib_light", title: "Reading light" } as never).select("id").single();
  check("facilities can log a campus issue", !facIns.error, facIns.error?.message);
  if (facIns.data) cleanup.unshift(() => admin.from("campus_maintenance_issues").delete().eq("id", (facIns.data as { id: string }).id));
  const housingIns = await housing.from("campus_maintenance_issues").insert({ university_id: uni.id, zone_type: "library", item_code: "lib_light", title: "x" } as never);
  check("housing cannot log a campus issue", !!housingIns.error);

  const alumniSuccess = await success.rpc("can_manage_alumni" as never, { _university_id: uni.id } as never);
  const alumniFacilities = await facilities.rpc("can_manage_alumni" as never, { _university_id: uni.id } as never);
  check("student success manages alumni", alumniSuccess.data === true, JSON.stringify(alumniSuccess));
  check("facilities cannot manage alumni", alumniFacilities.data !== true);
  check("student success does not see residences", !(await sees(success, "accommodations", acc.id)));
  check("student success does not see Pay batches", !(await sees(success, "pay_batches", batch.id)));

  const deptChange = await housing.rpc("set_staff_departments" as never, { _user_id: (await housing.auth.getUser()).data.user!.id, _departments: ["housing", "finance"] } as never);
  check("staff cannot give themselves another department", !!deptChange.error);
}
} finally {
  for (const fn of cleanup) { try { await fn(); } catch { /* ignore */ } }
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll department access checks passed");
process.exit(failed ? 1 : 0);
