/**
 * Adds three clearly labelled FICTIONAL residences for the UVU demo so the
 * accreditation results report, common failures list and Pay batch have
 * conditional and rejected examples. Run: bun scripts/ump-demo-residences.ts
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
const db = supabaseAdmin as any;
const UMP = "f6b46457-bebc-4f94-b786-3c37c15d9cc2";
const CAMPUS = "bca01bd2-79f5-448f-8688-590cd33d6e32";
const BATCH = "c25ece27-ace9-4b6d-884e-b1da5bc90d04";
const NSFAS = "e965cac6-9867-4163-ab5c-11c7ec722876";
const ADMIN = "455b8a99-8eb0-4890-9a13-3e70be421217";
const must = (r: any, w: string) => { if (r.error) throw new Error(w + ": " + r.error.message); return r.data; };

type Fail = { code: string; status?: string; value?: number; note: string };
const RES = [
  { key: "RIVERSIDE", name: "[Demo] Riverside Student Lodge", addr: "12 Riverside Drive, Mbombela (fictional)", lat: -25.4612, lng: 30.9701, km: 2.4, rooms: 40, students: 60,
    outcome: "conditional", score: 72.5, stars: 3, wifi: [18.4, 14.1, 6.2, 12.7],
    fails: [{ code: "RATIO-STOVE", value: 8, note: "8 stoves for 60 students (1:7.5)" }, { code: "SAF-03", status: "non_compliant", note: "Fire extinguishers past service date in Block B" }] as Fail[],
    funded: 6, invalid: false },
  { key: "KANYAMAZANE", name: "[Demo] KaNyamazane Campus House", addr: "48 Main Road, KaNyamazane (fictional)", lat: -25.4686, lng: 31.1694, km: 6.8, rooms: 30, students: 45,
    outcome: "conditional", score: 66.0, stars: 2, wifi: [13.2, 11.8, 10.4, 15.0],
    fails: [{ code: "RATIO-SHOWER", value: 6, note: "6 showers for 45 students (1:7.5)" }, { code: "RATIO-BASIN", value: 5, note: "5 basins for 45 students (1:9)" }, { code: "ROOM-SIZE-SINGLE", value: 7.1, note: "Single rooms measure 7.1 m²" }] as Fail[],
    funded: 4, invalid: false },
  { key: "SUNRISE", name: "[Demo] Sunrise Student Heights", addr: "7 Sunrise Avenue, White River (fictional)", lat: -25.3321, lng: 31.0115, km: 14.2, rooms: 36, students: 72,
    outcome: "rejected", score: 44.0, stars: 0, wifi: [4.1, 3.6, 7.9, 5.2],
    fails: [{ code: "FIRE-CERT", status: "non_compliant", note: "No valid Fire Certificate" }, { code: "ROOF-CERT", status: "non_compliant", note: "No roof loading certificate by a Pr Eng" }, { code: "ROOM-SIZE-SHARING", value: 11.8, note: "Sharing rooms measure 11.8 m²" }, { code: "RATIO-SHOWER", value: 9, note: "9 showers for 72 students (1:8)" }, { code: "SAF-03", status: "non_compliant", note: "Extinguishers missing on 2 floors" }] as Fail[],
    funded: 3, invalid: true },
];
const SUBS: Record<string, string> = { "RATIO-STOVE": "RATIO-STOVE", "RATIO-SHOWER": "RATIO-SHOWER", "RATIO-BASIN": "RATIO-BASIN" };

const reqs = must(await db.from("accreditation_requirements").select("id,code,answer_type,is_mandatory,ratio_students_per_unit,min_value,title").eq("active", true), "reqs");
const byCode = (c: string) => reqs.find((r: any) => r.code === c || r.code.startsWith(c));
console.log("ratio/room codes:", reqs.filter((r: any) => ["ratio", "minimum", "yes_no"].includes(r.answer_type)).map((r: any) => r.code).join(","));

for (const r of RES) {
  const old = must(await db.from("accommodations").select("id").eq("name", r.name), "find");
  if (old.length) { console.log("exists, skipping", r.name); continue; }
  const acc = must(await db.from("accommodations").insert({
    name: r.name, campus_id: CAMPUS, address: r.addr, distance_from_campus_km: r.km, total_rooms: r.rooms,
    owner_company: "Fictional demo landlord", description: "FICTIONAL residence for the UVU demo — not a real property.",
    notes: "DEMO DATA – fictional", latitude: r.lat, longitude: r.lng, location_source: "gps_on_site",
    location_captured_at: new Date().toISOString(), location_accuracy_m: 8, location_device_id: "GL-DEMO-0001",
    has_wifi: true, has_fire_safety_cert: r.outcome !== "rejected", has_zoning_cert: true,
  }).select("id").single(), "acc");
  must(await db.from("accommodation_universities").insert({ accommodation_id: acc.id, university_id: UMP, distance_km: r.km }), "link");
  const rooms = Array.from({ length: r.rooms }, (_, i) => ({ accommodation_id: acc.id, room_number: `${r.key[0]}${String(i + 1).padStart(3, "0")}`,
    room_type: i % 2 ? "sharing_double" : "single", capacity: i % 2 ? 2 : 1, monthly_rate: 4850, is_available: false }));
  must(await db.from("rooms").insert(rooms), "rooms");

  const app = must(await db.from("accreditation_applications").insert({ accommodation_id: acc.id, status: "draft", created_by: ADMIN,
    company_name: "Fictional demo landlord", contact_person: "Demo Contact", num_students: r.students }).select("id").single(), "app");
  // Wi-Fi 4 points
  const spots = ["Ground floor lounge", "Study room", "Top floor corridor", "Far-end bedroom"];
  must(await db.from("accreditation_wifi_tests").insert(r.wifi.map((d, i) => ({ application_id: app.id, point_no: i + 1, location: spots[i], download_mbps: d, upload_mbps: +(d / 2).toFixed(1), ping_ms: 20 + i * 7, recorded_by: ADMIN }))), "wifi");

  const items = must(await db.from("accreditation_checklist_items").select("id,requirement_id").eq("application_id", app.id), "items");
  for (const it of items) {
    const q = reqs.find((x: any) => x.id === it.requirement_id); if (!q || q.answer_type === "wifi_points") continue;
    const f = r.fails.find((x) => q.code === x.code || q.code.startsWith(x.code));
    const patch: any = { verified_by: ADMIN, verified_at: new Date().toISOString() };
    if (q.answer_type === "ratio") patch.provided_value = f?.value ?? Math.ceil(r.students / Number(q.ratio_students_per_unit)) + 1;
    else if (q.answer_type === "minimum") patch.provided_value = f?.value ?? Number(q.min_value) + 2;
    else patch.status = f?.status ?? "compliant";
    patch.evidence_note = f?.note ?? "Checked on site (demo)";
    if (q.is_mandatory && patch.status === "compliant") {
      must(await db.from("accreditation_documents").insert({ application_id: app.id, accommodation_id: acc.id, requirement_id: q.id, title: `${q.title} (demo copy)`, doc_type: "certificate", mime_type: "application/pdf", file_url: "demo://fictional-certificate.pdf", uploaded_by: ADMIN, expires_on: "2027-11-30" }), "doc");
    }
    must(await db.from("accreditation_checklist_items").update(patch).eq("id", it.id), "item " + q.code);
  }
  // Scores: scale each criterion so the overall score lands near target
  const scores = must(await db.from("accreditation_scores").select("id,criterion_id").eq("application_id", app.id), "scores");
  const crit = must(await db.from("accreditation_scorecard_criteria").select("id,max_score").in("id", scores.map((s: any) => s.criterion_id)), "crit");
  for (const s of scores) {
    const c = crit.find((x: any) => x.id === s.criterion_id); const max = Number(c?.max_score ?? 5);
    must(await db.from("accreditation_scores").update({ score: Math.round(max * r.score / 100), inspector_name: "Demo Inspector", scored_at: new Date().toISOString() }).eq("id", s.id), "score");
  }
  const decided = r.outcome === "rejected"
    ? { status: "rejected", rejection_reason: "Mandatory Fire Certificate and Roof Loading certificate missing; rooms under NSFAS size.", pass_status: "reject" }
    : { status: "accredited", pass_status: "conditional", valid_from: "2026-12-01", valid_until: "2027-11-30", star_rating: r.stars, reviewer_notes: "Conditional: fix listed items within 90 days." };
  must(await db.from("accreditation_applications").update({ submitted_at: "2026-10-20T08:00:00Z" , status: "submitted" }).eq("id", app.id), "submit");
  const res = await db.from("accreditation_applications").update({ ...decided, total_score: r.score, decision_at: "2026-11-05T10:00:00Z", assessor_name: "Demo Inspector" }).eq("id", app.id);
  if (res.error) console.log("decision error", r.name, res.error.message);

  // Funding rows in the November NSFAS batch
  const rows = Array.from({ length: r.funded }, (_, i) => {
    const n = `UMP26${r.key.slice(0, 2)}${String(i + 1).padStart(2, "0")}`;
    return { batch_id: BATCH, source_row: 900 + RES.indexOf(r) * 20 + i, record_action: "add", student_number: n, full_name: `Demo Student ${r.key[0]}${i + 1}`,
      email: `${n.toLowerCase()}@demo.grow-link.co.za`, funder_id: NSFAS, funder_code: "NSFAS", university_code: "UVU", programme_code: "NSFAS-2026",
      category: "accommodation", amount: 4850, period_month: "2026-11-01", start_date: "2026-11-01", end_date: "2026-11-30", recurring: true,
      beneficiary_code: r.key, beneficiary_name: r.name, accommodation_id: acc.id, student_bank_status: "not_applicable", academic_term: "2026",
      funder_approval_required: false, funder_approval_status: "not_applicable", sponsor_reference: `NSF26-${n}`, payment_purpose: "Accommodation – November 2026",
      carried_forward: false, status: r.invalid ? "invalid" : "valid", created_by: ADMIN,
      validation_errors: r.invalid ? [{ field: "accommodation_id", message: "Residence accreditation rejected – payment blocked until re-accredited" }] : [] };
  });
  must(await db.from("pay_batch_items").insert(rows), "batch");
  const fin = must(await db.from("accreditation_applications").select("status,pass_status,total_score").eq("id", app.id).single(), "fin");
  console.log(r.name, acc.id, fin);
}
