import { createClient } from "@supabase/supabase-js";
import { findItem } from "../src/lib/campus-maintenance-models";
const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const UNI = "f6b46457-bebc-4f94-b786-3c37c15d9cc2";
const day = 86_400_000;
await db.from("campus_inspection_schedules").delete().eq("university_id", UNI);
await db.from("campus_assignment_rules").delete().eq("university_id", UNI);
await db.from("campus_maintenance_issues").delete().eq("university_id", UNI);
await db.from("campus_maintenance_teams").delete().eq("university_id", UNI);
await db.from("campus_facilities").delete().eq("university_id", UNI);
const facs = [
  ["Admin Block A", "admin_block"], ["Chemistry Laboratory 2", "laboratory"], ["Science Building offices", "office"],
  ["Library ablutions (ground floor)", "ablution"], ["Lecture Block ablutions", "ablution"], ["Main corridor – Block C", "passage"],
  ["Main Library", "library"], ["Staff parking P1", "parking"], ["Student parking P3", "parking"],
  ["Central gardens", "garden"], ["Lecture Hall 101", "lecture_hall"], ["Student dining hall", "dining"],
].map(([name, facility_type]) => ({ university_id: UNI, name, facility_type }));
const { data: F, error } = await db.from("campus_facilities").insert(facs).select();
if (error) throw error;
const id = (n: string) => F!.find((f) => f.name === n)!.id;
const { data: staff } = await db.from("staff_university_assignments").select("user_id").eq("university_id", UNI);
const members = (staff ?? []).map((s) => s.user_id);
const teamDefs = [
  ["Plumbing team", "plumbing"], ["Electrical team", "electrical"], ["Grounds & security", "grounds"],
  ["HVAC contractors (CoolAir)", "hvac"], ["Laboratory safety officer", null], ["ICT support", "ict"],
] as const;
const { data: T, error: te } = await db.from("campus_maintenance_teams").insert(teamDefs.map(([name, trade]) => ({
  university_id: UNI, name, trade, member_ids: members, contact_email: `${name.split(" ")[0].toLowerCase()}@demo.grow-link.co.za`,
}))).select();
if (te) throw te;
const tid = (n: string) => T!.find((t) => t.name === n)!.id;
await db.from("campus_assignment_rules").insert([
  { university_id: UNI, team_id: tid("Plumbing team"), trade: "plumbing" },
  { university_id: UNI, team_id: tid("Electrical team"), trade: "electrical" },
  { university_id: UNI, team_id: tid("Grounds & security"), trade: "grounds" },
  { university_id: UNI, team_id: tid("Grounds & security"), trade: "security" },
  { university_id: UNI, team_id: tid("HVAC contractors (CoolAir)"), trade: "hvac" },
  { university_id: UNI, team_id: tid("ICT support"), trade: "ict" },
  { university_id: UNI, team_id: tid("Laboratory safety officer"), zone_type: "laboratory" },
]);
const rows: any[] = [];
const add = (fac: string, zone: string, code: string, title: string, daysAgo: number, status: string, priority = "medium", cost?: number, who?: string) =>
  rows.push({ university_id: UNI, facility_id: id(fac), zone_type: zone, item_code: code, title, priority, status, trade: findItem(code)?.trade ?? null,
    created_at: new Date(Date.now() - daysAgo * day).toISOString(), cost: cost ?? null, assigned_to: who ?? null,
    resolved_at: status === "resolved" ? new Date(Date.now() - daysAgo * day + (findItem(code)?.slaHours ?? 24) * (0.5 + ((daysAgo * 7) % 13) / 10) * 3600_000).toISOString() : null });
for (const d of [80, 55, 30, 8]) add("Library ablutions (ground floor)", "ablution", "abl_flush", "Leaking / broken flush valve", d, d === 8 ? "open" : "resolved", "high", 450, "Plumbing team");
for (const d of [60, 25, 2]) add("Lecture Block ablutions", "ablution", "abl_blocked", "Blocked toilet / basin", d, d === 2 ? "in_progress" : "resolved", "urgent", 300, "Plumbing team");
add("Lecture Block ablutions", "ablution", "abl_tap", "Dripping tap", 12, "resolved", "low", 80, "Plumbing team");
for (const d of [70, 40, 6]) add("Main corridor – Block C", "passage", "pas_light", "Corridor light out", d, d === 6 ? "assigned" : "resolved", "medium", 220, "Electrical team");
add("Main corridor – Block C", "passage", "pas_emergency", "Emergency light / exit sign", 4, "open", "high");
add("Admin Block A", "admin_block", "adm_lift", "Lift out of service", 95, "resolved", "high", 4200, "LiftCo");
add("Admin Block A", "admin_block", "adm_lift", "Air-con not cooling", 15, "awaiting_parts", "high", undefined, "CoolAir contractors");
add("Science Building offices", "office", "off_socket", "Power socket dead", 3, "open");
add("Main Library", "library", "lib_hvac", "Climate control failure", 20, "resolved", "high", 3500, "CoolAir contractors");
add("Main Library", "library", "lib_gate", "Access / security gate", 1, "open", "urgent");
add("Staff parking P1", "parking", "par_boom", "Boom gate fault", 45, "resolved", "high", 900, "Security tech");
add("Staff parking P1", "parking", "par_boom", "Boom gate fault", 5, "in_progress", "high", undefined, "Security tech");
add("Student parking P3", "parking", "par_flood", "Floodlight out", 10, "open", "medium");
add("Central gardens", "garden", "gar_irrigation", "Irrigation pipe burst", 18, "resolved", "medium", 650, "Grounds team");
add("Central gardens", "garden", "gar_tree", "Tree hazard / branch", 2, "assigned", "high", undefined, "Grounds team");
add("Lecture Hall 101", "lecture_hall", "lec_projector", "Projector / AV fault", 7, "resolved", "medium", 0, "ICT");
add("Student dining hall", "dining", "din_grease", "Grease trap blocked", 9, "open", "high");
add("Chemistry Laboratory 2", "laboratory", "lab_fumehood", "Fume cupboard extraction fault", 14, "resolved", "urgent", 2400, "CoolAir contractors");
add("Chemistry Laboratory 2", "laboratory", "lab_eyewash", "Eye-wash / safety shower", 3, "open", "high");
const r = await db.from("campus_maintenance_issues").insert(rows);
if (r.error) throw r.error;
const today = new Date(Date.now() + 2 * 3600_000);
const due = (d: number) => new Date(today.getTime() + d * day).toISOString().slice(0, 10);
const sched = (fac: string, zone: string, task: string, every: number, dueIn: number, team: string, equipment?: string) =>
  ({ university_id: UNI, facility_id: id(fac), zone_type: zone, task, every_days: every, next_due: due(dueIn), team_id: tid(team), equipment: equipment ?? null,
     last_done_at: new Date(Date.now() - (every - dueIn) * day).toISOString() });
const s2 = await db.from("campus_inspection_schedules").insert([
  sched("Admin Block A", "admin_block", "Lift service", 30, -4, "Electrical team", "Lift 1 (Otis)"),
  sched("Admin Block A", "admin_block", "Generator test run", 30, 2, "Electrical team", "500 kVA standby generator"),
  sched("Chemistry Laboratory 2", "laboratory", "Fume cupboard airflow test", 180, -10, "Laboratory safety officer", "Fume cupboards 1–4"),
  sched("Chemistry Laboratory 2", "laboratory", "Eye-wash & safety shower flush", 7, 0, "Laboratory safety officer"),
  sched("Library ablutions (ground floor)", "ablution", "Flush valve & trap check", 30, 5, "Plumbing team"),
  sched("Main corridor – Block C", "passage", "Emergency light battery test", 30, -1, "Electrical team"),
  sched("Main Library", "library", "HVAC service", 90, 20, "HVAC contractors (CoolAir)"),
  sched("Staff parking P1", "parking", "Boom gate service", 90, 40, "Grounds & security"),
  sched("Central gardens", "garden", "Tree inspection", 180, 60, "Grounds & security"),
  sched("Lecture Hall 101", "lecture_hall", "AV equipment check", 30, 12, "ICT support"),
]);
if (s2.error) throw s2.error;
// trigger nulls resolved_at on insert only if not resolved; restore created_at-based resolved times
console.log("facilities", F!.length, "issues", rows.length);
