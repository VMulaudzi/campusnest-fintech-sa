/**
 * Completes Lowveld Student Village's accredited UMP application with the newer checklist items
 * (NSFAS ratios, room sizes, room furniture, safety Yes/No, Wi-Fi 4 points) so the full
 * accreditation breakdown shows every item. Re-runnable. Run: bun scripts/ump-demo-lowveld-breakdown.ts
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
const db = supabaseAdmin as any;
const APP = "9acd4d43-ec38-4c09-b19d-951dea9eb5d4";
const UMP = "f6b46457-bebc-4f94-b786-3c37c15d9cc2";
const ADMIN = "455b8a99-8eb0-4890-9a13-3e70be421217";
const STUDENTS = 112;
const must = (r: any, w: string) => { if (r.error) throw new Error(w + ": " + r.error.message); return r.data; };
const RATIO: Record<string, number> = { Stoves: 24, Toilets: 26, Showers: 25, Fridges: 24, "Wash basins": 18 };

const u1 = await db.from("accreditation_applications").update({ student_count: STUDENTS, num_students: STUDENTS }).eq("id", APP);
if (u1.error) must(await db.from("accreditation_applications").update({ num_students: STUDENTS }).eq("id", APP), "students");

const reqs = must(await db.from("accreditation_requirements").select("*").eq("active", true).or(`university_id.is.null,university_id.eq.${UMP}`), "reqs");
const have = new Set(must(await db.from("accreditation_checklist_items").select("requirement_id").eq("application_id", APP), "items").map((i: any) => i.requirement_id));
const missing = reqs.filter((r: any) => !have.has(r.id));
if (missing.length) must(await db.from("accreditation_checklist_items").insert(missing.map((r: any) => ({ application_id: APP, requirement_id: r.id }))), "insert");

// Wi-Fi 4 points
must(await db.from("accreditation_wifi_tests").delete().eq("application_id", APP), "wifi del");
const spots = ["Ground floor lounge", "Study centre", "Block C top corridor", "Far-end bedroom C214"];
const speeds = [31.4, 27.8, 22.6, 19.3];
must(await db.from("accreditation_wifi_tests").insert(speeds.map((d, i) => ({ application_id: APP, point_no: i + 1, location: spots[i], download_mbps: d, upload_mbps: +(d / 2).toFixed(1), ping_ms: 14 + i * 5, recorded_by: ADMIN, tested_at: "2026-10-28T09:00:00Z" }))), "wifi");

const items = must(await db.from("accreditation_checklist_items").select("id, requirement_id, status, provided_value").eq("application_id", APP), "items2");
for (const it of items) {
  const q = reqs.find((r: any) => r.id === it.requirement_id); if (!q) continue;
  const patch: any = { verified_by: ADMIN, verified_at: "2026-10-28T12:00:00Z" };
  if (q.answer_type === "ratio") patch.provided_value = RATIO[q.title] ?? Math.ceil(STUDENTS / Number(q.ratio_students_per_unit)) + 2;
  else if (q.answer_type === "minimum") patch.provided_value = Number(q.min_value) === 14 ? 15.5 : 9.2;
  else if (q.answer_type === "wifi_points") patch.evidence_note = "4 points tested, slowest 19.3 Mbps";
  else if (it.status !== "pending") continue; // keep inspector's existing answers
  else patch.status = "compliant";
  if (!patch.evidence_note) patch.evidence_note = q.answer_type === "ratio" ? `Counted on site for ${STUDENTS} students` : "Checked on site";
  const r = await db.from("accreditation_checklist_items").update(patch).eq("id", it.id);
  if (r.error) console.log("skip", q.title, r.error.message);
}
const out = must(await db.from("accreditation_checklist_items").select("status").eq("application_id", APP), "final");
console.log("items", out.length, out.reduce((m: any, i: any) => ((m[i.status] = (m[i.status] ?? 0) + 1), m), {}));
