/**
 * Private vs university-owned residences.
 *
 * - The owning university's Student Housing staff are the landlord of university-owned residences
 *   (landlord tools follow owns_accommodation) and are the only ones who can mark a residence university-owned.
 * - A private landlord can never turn their residence into a university-owned one.
 * - Facilities staff never see student residences, but do log staff-accommodation maintenance.
 *
 * Run with:  bun tests/accommodation-ownership.e2e.ts
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
let failed = 0;
const check = (name: string, pass: boolean, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
};
const cleanup: Array<() => PromiseLike<unknown>> = [];
const stamp = Date.now();
async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}
async function user(
  label: string,
  role: string,
  uniId?: string,
  dept?: string,
): Promise<{ c: SupabaseClient; uid: string }> {
  const email = `own-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const uid = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(uid));
  cleanup.unshift(() => admin.from("user_roles").delete().eq("user_id", uid));
  cleanup.unshift(() => admin.from("staff_university_assignments").delete().eq("user_id", uid));
  await admin.from("user_roles").delete().eq("user_id", uid);
  await must(admin.from("user_roles").insert({ user_id: uid, role } as never), "role");
  if (uniId && dept)
    await must(
      admin
        .from("staff_university_assignments")
        .insert({ user_id: uid, university_id: uniId, departments: [dept] } as never),
      "assignment",
    );
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { c, uid };
}

try {
  const uni = (await must(
    admin
      .from("universities")
      .insert({
        name: `Ownership Test University ${stamp}`,
        short_code: `OT${stamp % 10000}`,
      } as never)
      .select("id")
      .single(),
    "uni",
  )) as { id: string };
  cleanup.push(() => admin.from("universities").delete().eq("id", uni.id));
  const campus = (await must(
    admin
      .from("campuses")
      .insert({
        name: `Ownership Campus ${stamp}`,
        institution: "Ownership Test University",
        university_id: uni.id,
      } as never)
      .select("id")
      .single(),
    "campus",
  )) as { id: string };
  cleanup.unshift(() => admin.from("campuses").delete().eq("id", campus.id));

  const housing = await user("housing", "university_staff", uni.id, "housing");
  const facilities = await user("facilities", "university_staff", uni.id, "facilities");
  const landlord = await user("landlord", "accommodation_provider");

  const priv = (await must(
    admin
      .from("accommodations")
      .insert({
        name: `Private Res ${stamp}`,
        campus_id: campus.id,
        owner_user_id: landlord.uid,
      } as never)
      .select("id")
      .single(),
    "private res",
  )) as { id: string };
  cleanup.unshift(() => admin.from("accommodations").delete().eq("id", priv.id));
  const uniRes = (await must(
    admin
      .from("accommodations")
      .insert({
        name: `University Res ${stamp}`,
        campus_id: campus.id,
        ownership: "university",
        owner_university_id: uni.id,
      } as never)
      .select("id")
      .single(),
    "university res",
  )) as { id: string };
  cleanup.unshift(() => admin.from("accommodations").delete().eq("id", uniRes.id));

  const owns = async (c: SupabaseClient, id: string) =>
    (await c.rpc("owns_accommodation" as never, { _accommodation_id: id } as never)).data === true;
  check(
    "Student Housing is the landlord of a university-owned residence",
    await owns(housing.c, uniRes.id),
  );
  check(
    "Student Housing is not the landlord of a private residence",
    !(await owns(housing.c, priv.id)),
  );
  check(
    "a private landlord stays landlord of their own residence",
    await owns(landlord.c, priv.id),
  );
  check("facilities staff are never a residence landlord", !(await owns(facilities.c, uniRes.id)));

  const flip = await landlord.c
    .from("accommodations")
    .update({ ownership: "university", owner_university_id: uni.id } as never)
    .eq("id", priv.id);
  const after = (await must(
    admin.from("accommodations").select("ownership").eq("id", priv.id).single(),
    "reread",
  )) as { ownership: string };
  check(
    "a private landlord cannot make their residence university-owned",
    !!flip.error && after.ownership === "private",
    flip.error?.message ?? after.ownership,
  );

  const mark = await housing.c
    .from("accommodations")
    .update({ ownership: "university", owner_university_id: uni.id } as never)
    .eq("id", priv.id)
    .select("ownership");
  check(
    "Student Housing can mark a residence university-owned",
    !mark.error && (mark.data as { ownership: string }[] | null)?.[0]?.ownership === "university",
    mark.error?.message,
  );
  const back = await housing.c
    .from("accommodations")
    .update({ ownership: "private", owner_university_id: null } as never)
    .eq("id", priv.id)
    .select("ownership");
  check(
    "Student Housing can hand it back to private",
    !back.error && (back.data as { ownership: string }[] | null)?.[0]?.ownership === "private",
    back.error?.message,
  );

  const bad = await admin
    .from("accommodations")
    .update({ ownership: "university", owner_university_id: null } as never)
    .eq("id", priv.id);
  check("a university-owned residence must name its university", !!bad.error);

  check(
    "facilities do not see student residences",
    ((await facilities.c.from("accommodations").select("id").eq("id", uniRes.id)).data ?? [])
      .length === 0,
  );
  const staffIssue = await facilities.c
    .from("campus_maintenance_issues")
    .insert({
      university_id: uni.id,
      zone_type: "staff_accommodation",
      item_code: "stf_geyser",
      title: "No hot water",
    } as never)
    .select("id")
    .single();
  check(
    "facilities log staff-accommodation maintenance",
    !staffIssue.error,
    staffIssue.error?.message,
  );
  if (staffIssue.data)
    cleanup.unshift(() =>
      admin
        .from("campus_maintenance_issues")
        .delete()
        .eq("id", (staffIssue.data as { id: string }).id),
    );
  const resIssue = await facilities.c.from("campus_maintenance_issues").insert({
    university_id: uni.id,
    zone_type: "residence",
    item_code: "x",
    title: "Student residence",
  } as never);
  check("campus maintenance still refuses student residences", !!resIssue.error);
} finally {
  for (const fn of cleanup) {
    try {
      await fn();
    } catch {
      /* ignore */
    }
  }
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll ownership checks passed");
process.exit(failed ? 1 : 0);
