// Demo: rename the demo university to a fictitious one and set up one sign-in per department.
import { createClient } from "@supabase/supabase-js";
const db = createClient(process.env.VITE_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const UNI = "f6b46457-bebc-4f94-b786-3c37c15d9cc2";
const PASSWORD = "UvuDemo2026!";
const must = <T>(r: { data: T; error: any }) => { if (r.error) throw r.error; return r.data; };

must(await db.from("universities").update({ name: "Ubuntu Valley University", short_code: "UVU", website: null }).eq("id", UNI));
must(await db.from("campuses").update({ name: "Ubuntu Valley Main Campus" }).eq("id", "bca01bd2-79f5-448f-8688-590cd33d6e32"));
must(await db.from("campuses").update({ name: "Ubuntu Valley Hilltop Campus" }).eq("id", "fbf167d3-f54e-4556-864a-a54dcd599a64"));

const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
const byEmail = (e: string) => list.users.find((u) => u.email === e);

async function ensureUser(email: string, fullName: string, departments: string[]) {
  let user = byEmail(email);
  if (!user) {
    const r = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: fullName } });
    if (r.error) throw r.error;
    user = r.data.user!;
  }
  await db.from("profiles").upsert({ id: user.id, email, full_name: fullName, university_id: UNI, onboarded_at: new Date().toISOString() });
  await db.from("user_roles").upsert({ user_id: user.id, role: "university_staff" }, { onConflict: "user_id,role" });
  must(await db.from("staff_university_assignments").upsert({ user_id: user.id, university_id: UNI, departments }, { onConflict: "user_id" }));
  console.log(email, departments.join(","));
  return user.id;
}

await ensureUser("uvu.housing@demo.grow-link.co.za", byEmail("uvu.housing@demo.grow-link.co.za")?.user_metadata?.full_name ?? "Housing Officer", ["housing"]);
await ensureUser("uvu.finance@demo.grow-link.co.za", byEmail("uvu.finance@demo.grow-link.co.za")?.user_metadata?.full_name ?? "Finance Officer", ["finance"]);
const fac = await ensureUser("uvu.facilities@demo.grow-link.co.za", "Thabo Facilities (demo)", ["facilities"]);
await ensureUser("uvu.success@demo.grow-link.co.za", "Naledi Student Success (demo)", ["student_success"]);

// Facilities manager is the member of every campus maintenance team.
const teams = must(await db.from("campus_maintenance_teams").select("id").eq("university_id", UNI)) as { id: string }[];
for (const t of teams) await db.from("campus_maintenance_teams").update({ member_ids: [fac] }).eq("id", t.id);
console.log("teams updated", teams.length);
