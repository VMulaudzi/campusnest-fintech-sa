// Replaces leftover "UMP" / "University of Mpumalanga" text in demo records with Ubuntu Valley
// University (UVU). Audit and sign-in logs are history and are left as they were. Safe to re-run.
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const fix = (v: unknown): unknown => {
  if (typeof v === "string")
    return v.replace(/University of Mpumalanga/g, "Ubuntu Valley University").replace(/\bUMP\b/g, "UVU").replace(/UMP(?=[0-9])/g, "UVU").replace(/UVU Mbombela Campus/g, "Ubuntu Valley Main Campus")
      .replace(/ump\.(student|housing|finance)@/g, "uvu.$1@");
  if (Array.isArray(v)) return v.map(fix);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]));
  return v;
};
const TARGETS: [string, string[]][] = [
  ["pay_funding_allocations", ["notes"]],
  ["pay_student_ledger_entries", ["description"]],
  ["internet_speed_tests", ["location_note"]],
  ["notifications", ["title", "body"]],
  ["pay_batches", ["reference", "title", "notes"]],
  ["pay_batch_items", ["university_code", "email", "validation_errors", "student_number", "sponsor_reference"]],
  ["students", ["student_number"]],
  ["accommodations", ["description"]],
  ["accreditation_applications", ["reference"]],
  ["transport_schedules", ["notes"]],
  ["funder_allowance_rules", ["notes"]],
  ["partner_verifications", ["reviewer_notes"]],
  ["maintenance_requests", ["reporter_contact"]],
];
for (const [table, cols] of TARGETS) {
  let changed = 0, failed = 0;
  for (const col of cols) {
    const { data, error } = await db.from(table).select(`id, ${col}`).or(
      col === "validation_errors" ? `${col}.not.is.null` : `${col}.ilike.%UMP%,${col}.ilike.%Mpumalanga%,${col}.ilike.%ump.%`,
    ).limit(5000);
    if (error) { console.log(table, col, "read error", error.message); continue; }
    for (const row of data as Record<string, unknown>[]) {
      const next = fix(row[col]);
      if (JSON.stringify(next) === JSON.stringify(row[col])) continue;
      const { error: e } = await db.from(table).update({ [col]: next } as never).eq("id", row.id as string);
      if (e) { failed++; if (failed < 3) console.log(table, col, e.message); } else changed++;
    }
  }
  console.log(table, "updated", changed, failed ? `failed ${failed}` : "");
}
