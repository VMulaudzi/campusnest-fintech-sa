/**
 * Places FICTIONAL demo students in the two UVU-owned residences so the
 * Student Housing "Private vs University-owned" comparison has real occupancy.
 * Funded students UVU26RI01–06 / UVU26KA01–04 match the November NSFAS batch rows.
 * Safe to re-run: existing student numbers are reused, occupied beds skipped.
 * Run: bun scripts/uvu-demo-university-owned-students.ts
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
const db = supabaseAdmin as any;
const CAMPUS = "bca01bd2-79f5-448f-8688-590cd33d6e32";
const must = (r: any, w: string) => { if (r.error) throw new Error(w + ": " + r.error.message); return r.data; };

const PLAN = [
  { key: "RI", id: "e4fd8f5b-ed67-4d6b-aec7-fab4deb3028c", name: "Riverside", students: 52, seed: 11 },
  { key: "KA", id: "fd9db995-65a1-4b93-855e-71408143c876", name: "KaNyamazane", students: 36, seed: 29 },
];
const FIRST = ["Ayanda","Bongani","Karabo","Lindiwe","Mpho","Naledi","Sibusiso","Thandeka","Tshepo","Zanele","Kagiso","Nomvula","Sipho","Palesa","Lerato","Mandla","Nokuthula","Vusi","Hlengiwe","Tumelo","Asanda","Musa","Precious","Andile","Khanyisile","Sello","Dineo","Thabo","Unathi","Xolani"];
const LAST = ["Nkosi","Mahlangu","Sibiya","Mokoena","Ngwenya","Mashele","Shabangu","Maseko","Zulu","Mabuza","Nkuna","Mathebula","Dlamini","Baloyi","Chauke","Mnisi"];
const COURSES = ["BSc Agriculture","Diploma in Hospitality Management","BCom Accounting","BEd Senior Phase","Diploma in Nature Conservation","BSc Computer Science","BA Development Studies","Diploma in ICT","BSc Environmental Science","LLB"];
const luhn = (s: string) => { let sum = 0; s.split("").reverse().forEach((d, i) => { let n = +d; if (i % 2 === 0) { n *= 2; if (n > 9) n -= 9; } sum += n; }); return String((10 - (sum % 10)) % 10); };
const idNumber = (seed: number, i: number) => {
  const yy = String(3 + (i % 4)).padStart(2, "0"), mm = String(1 + ((seed + i) % 12)).padStart(2, "0"), dd = String(1 + ((seed * 3 + i) % 28)).padStart(2, "0");
  const base = `${yy}${mm}${dd}${String(5000 + seed * 100 + i).padStart(4, "0")}08`;
  return base + luhn(base);
};

let created = 0, placed = 0;
const newAllocs: string[] = [];
for (const p of PLAN) {
  const rooms = must(await db.from("rooms").select("id,room_number,room_type,capacity,monthly_rate").eq("accommodation_id", p.id).order("room_number"), "rooms");
  const roomIds = rooms.map((r: any) => r.id);
  const active = must(await db.from("allocations").select("room_id,bed_label,student_id").in("room_id", roomIds).eq("status", "active"), "active");
  const taken = new Set(active.map((a: any) => `${a.room_id}:${a.bed_label}`));
  const housed = new Set(active.map((a: any) => a.student_id));
  // Bed list, leaving a few spread-out vacancies (every 7th bed) for realism.
  const beds: { room: any; label: string }[] = [];
  rooms.forEach((r: any) => { for (let b = 0; b < r.capacity; b++) beds.push({ room: r, label: "ABCD"[b] }); });
  const freeBeds = beds.filter((b, i) => i % 7 !== 6 && !taken.has(`${b.room.id}:${b.label}`));

  for (let i = 0; i < p.students; i++) {
    const num = `UVU26${p.key}${String(i + 1).padStart(2, "0")}`;
    let st = must(await db.from("students").select("id").eq("student_number", num).maybeSingle(), "find student");
    if (!st) {
      const f = FIRST[(i * 7 + p.seed) % FIRST.length], l = LAST[(i * 5 + p.seed) % LAST.length];
      st = must(await db.from("students").insert({
        first_name: f, last_name: l, id_number: idNumber(p.seed, i), email: `${num.toLowerCase()}@demo.grow-link.co.za`,
        phone: `073${String(4000000 + p.seed * 10000 + i * 137).slice(-7)}`, campus_id: CAMPUS, student_number: num,
        course: COURSES[(i + p.seed) % COURSES.length], year_of_study: 1 + (i % 4),
        nsfas_reference: i % 5 === 4 ? null : `NSF26-${p.key}${String(i + 1).padStart(4, "0")}`,
      }).select("id").single(), "insert student");
      created++;
    }
    if (housed.has(st.id)) continue;
    const bed = freeBeds.shift();
    if (!bed) { console.log("no free bed for", num); break; }
    const al = must(await db.from("allocations").insert({
      student_id: st.id, room_id: bed.room.id, bed_label: bed.label, status: "active",
      lease_start: "2026-02-01", lease_end: "2026-11-30", monthly_rate: bed.room.monthly_rate,
      notes: "[UVU demo data] University-owned residence placement",
    }).select("id").single(), "allocate");
    newAllocs.push(al.id); placed++;
  }
  const cap = rooms.reduce((s: number, r: any) => s + r.capacity, 0);
  const { count } = await db.from("allocations").select("id", { count: "exact", head: true }).in("room_id", roomIds).eq("status", "active");
  console.log(`${p.name}: ${count} of ${cap} beds occupied`);
}
// Keep admin inboxes clean: drop the per-placement "New allocation created" notices for these demo rows.
for (let i = 0; i < newAllocs.length; i += 50) {
  await db.from("notifications").delete().eq("event_type", "alloc_created").in("metadata->>allocation_id", newAllocs.slice(i, i + 50));
}
console.log({ created, placed });
