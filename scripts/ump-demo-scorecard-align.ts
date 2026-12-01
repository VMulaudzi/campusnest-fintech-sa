/**
 * Score cards now come from the checklist. This sets the fictional UMP demo residences' checklist answers so
 * their checklist-derived results keep the demo story: Riverside + KaNyamazane conditional, Sunrise rejected.
 * Re-runnable. Run: set -a; . ./.env; set +a; bun scripts/ump-demo-scorecard-align.ts
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
const db = supabaseAdmin as any;
const must = (r: any, w: string) => { if (r.error) throw new Error(w + ": " + r.error.message); return r.data; };

type Fix = { title: string; status?: "non_compliant" | "compliant"; value?: number; note: string };
const PLAN: Record<string, { name: string; fixes: Fix[] }> = {
  "52968132-2818-44f1-ba0c-981c064eebd0": { name: "Riverside", fixes: [
    { title: "Showers", value: 10, note: "10 showers counted for 60 students (needs 12)" },
    { title: "Study lamp", status: "non_compliant", note: "No study lamps in 14 rooms" },
    { title: "Backup power", status: "non_compliant", note: "No generator or inverter" },
  ] },
  "b769d2b0-d9db-446e-a265-509716c28bf5": { name: "KaNyamazane", fixes: [
    { title: "Backup power", status: "non_compliant", note: "No backup power" },
    { title: "Fire extinguishers serviced", status: "non_compliant", note: "Service tags expired June 2026" },
    { title: "Study areas", status: "non_compliant", note: "No quiet study area" },
    { title: "Pest control programme", status: "non_compliant", note: "No pest-control contract" },
  ] },
  "3da7e7c3-db1d-4fe4-b92e-ad1236fff5c9": { name: "Sunrise", fixes: [
    { title: "Showers", value: 9, note: "9 showers counted for 72 students (needs 15)" },
    { title: "Toilets", value: 10, note: "10 toilets counted for 72 students (needs 15)" },
    { title: "PSIRA-registered guards — 2 per shift", status: "non_compliant", note: "One unregistered guard at night" },
    { title: "Electric fence", status: "non_compliant", note: "No electric fence" },
    { title: "Pest control programme", status: "non_compliant", note: "Cockroaches in kitchen" },
    { title: "Backup power", status: "non_compliant", note: "No backup power" },
    { title: "Study areas", status: "non_compliant", note: "No study area" },
    { title: "Complaints register", status: "non_compliant", note: "No complaints register kept" },
    { title: "Study lamp", status: "non_compliant", note: "No study lamps" },
  ] },
};

for (const [app, { name, fixes }] of Object.entries(PLAN)) {
  const items = must(await db.from("accreditation_checklist_items")
    .select("id, requirement:accreditation_requirements(title, answer_type)").eq("application_id", app), name);
  for (const f of fixes) {
    const it = items.find((i: any) => i.requirement?.title === f.title);
    if (!it) { console.log(name, "missing item", f.title); continue; }
    const patch: any = { evidence_note: f.note, verified_at: "2026-10-28T12:00:00Z" };
    if (f.value !== undefined) patch.provided_value = f.value; else patch.status = f.status;
    must(await db.from("accreditation_checklist_items").update(patch).eq("id", it.id), `${name} ${f.title}`);
  }
  const a = must(await db.from("accreditation_applications").select("total_score, pass_status, star_rating").eq("id", app).single(), name);
  console.log(name, a);
}
