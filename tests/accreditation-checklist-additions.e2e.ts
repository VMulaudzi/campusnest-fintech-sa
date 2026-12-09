/**
 * Standard accreditation checklist + university additions.
 *
 * - University staff add, edit and remove items only for their own university.
 * - Nobody (not even a super admin) can remove a standard certificate
 *   (plans, zoning, COO, Electrical CoC, Fire Certificate, structural integrity, roof loading) or make it optional.
 * - A university's addition reaches only open accreditations of residences that serve it.
 *
 * Run with:  bun tests/accreditation-checklist-additions.e2e.ts
 */
import { createClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
let failed = 0;
const check = (name: string, pass: boolean, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
};
const cleanup: Array<() => Promise<unknown>> = [];
const stamp = Date.now();
const STD_CODES = ["PLANS", "ZONING", "COO", "COC", "FIRE", "STRUCT", "ROOF"];

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function signedIn(role: string, universityId?: string) {
  const email = `acc-add-${role}-${stamp}-${Math.random().toString(36).slice(2, 6)}@grow-link-test.local`;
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
  await must(admin.from("user_roles").insert({ user_id: uid, role } as never), "role");
  if (universityId) {
    await must(
      admin
        .from("staff_university_assignments")
        .insert({ user_id: uid, university_id: universityId } as never),
      "assignment",
    );
    cleanup.unshift(() => admin.from("staff_university_assignments").delete().eq("user_id", uid));
  }
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  await c.auth.signInWithPassword({ email, password });
  return c;
}

try {
  const uniA = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Add Uni A ${stamp}` } as never)
      .select("id")
      .single(),
    "uni A",
  )) as { id: string };
  const uniB = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Add Uni B ${stamp}` } as never)
      .select("id")
      .single(),
    "uni B",
  )) as { id: string };
  cleanup.push(() => admin.from("universities").delete().in("id", [uniA.id, uniB.id]));

  const staffA = await signedIn("university_staff", uniA.id);
  const sa = await signedIn("super_admin");

  // University staff: own additions only
  const own = await staffA
    .from("accreditation_requirements")
    .insert({
      code: `ZZA-${stamp}`,
      title: "Uni A item",
      category: "Safety",
      university_id: uniA.id,
    } as never)
    .select("id")
    .single();
  check(
    "university staff can add an item for their own university",
    !own.error && !!own.data,
    own.error?.message,
  );
  if (own.data)
    cleanup.unshift(() =>
      admin
        .from("accreditation_requirements")
        .delete()
        .eq("id", (own.data as { id: string }).id),
    );

  const other = await staffA
    .from("accreditation_requirements")
    .insert({
      code: `ZZB-${stamp}`,
      title: "Uni B item",
      category: "Safety",
      university_id: uniB.id,
    } as never)
    .select("id");
  check(
    "university staff cannot add an item for another university",
    !!other.error || (other.data ?? []).length === 0,
  );

  const std = await staffA
    .from("accreditation_requirements")
    .insert({
      code: `ZZS-${stamp}`,
      title: "Standard item",
      category: "Safety",
      university_id: null,
    } as never)
    .select("id");
  check(
    "university staff cannot add to the standard checklist",
    !!std.error || (std.data ?? []).length === 0,
  );

  const editStd = await staffA
    .from("accreditation_requirements")
    .update({ title: "hacked" } as never)
    .eq("standard_code", "FIRE")
    .select("id");
  check("university staff cannot change a standard item", (editStd.data ?? []).length === 0);

  // Standard certificates are locked for everyone
  const del = await sa
    .from("accreditation_requirements")
    .delete()
    .eq("standard_code", "FIRE")
    .select("id");
  check(
    "super admin cannot remove the Fire Certificate",
    !!del.error || (del.data ?? []).length === 0,
  );
  const opt = await sa
    .from("accreditation_requirements")
    .update({ is_mandatory: false } as never)
    .eq("standard_code", "COO")
    .select("id");
  check("super admin cannot make the COO optional", !!opt.error || (opt.data ?? []).length === 0);
  const optRoof = await sa
    .from("accreditation_requirements")
    .update({ is_mandatory: false } as never)
    .eq("standard_code", "ROOF")
    .select("id");
  check(
    "super admin cannot make the Roof Loading Certificate optional",
    !!optRoof.error || (optRoof.data ?? []).length === 0,
  );
  const delZone = await sa
    .from("accreditation_requirements")
    .delete()
    .eq("standard_code", "ZONING")
    .select("id");
  check(
    "super admin cannot remove the Zoning Certificate",
    !!delZone.error || (delZone.data ?? []).length === 0,
  );
  const { data: still } = await admin
    .from("accreditation_requirements")
    .select("is_mandatory, active")
    .in("standard_code", STD_CODES);
  check(
    "all seven standard certificates remain mandatory and on",
    (still ?? []).length === 7 && (still ?? []).every((r) => r.is_mandatory && r.active),
  );

  // Additions reach only residences serving that university
  const accom = (await must(
    admin
      .from("accommodations")
      .insert({ name: `ZZ Add Res ${stamp}` } as never)
      .select("id")
      .single(),
    "residence",
  )) as { id: string };
  cleanup.push(() => admin.from("accommodations").delete().eq("id", accom.id));
  await must(
    admin
      .from("accommodation_universities")
      .insert({ accommodation_id: accom.id, university_id: uniB.id } as never),
    "link",
  );
  cleanup.unshift(() =>
    admin.from("accommodation_universities").delete().eq("accommodation_id", accom.id),
  );
  const app = (await must(
    admin
      .from("accreditation_applications")
      .insert({ accommodation_id: accom.id } as never)
      .select("id")
      .single(),
    "application",
  )) as { id: string };
  cleanup.unshift(() => admin.from("accreditation_applications").delete().eq("id", app.id));
  const { data: items } = await admin
    .from("accreditation_checklist_items")
    .select("requirement:accreditation_requirements(university_id, standard_code)")
    .eq("application_id", app.id);
  const reqs = (items ?? []).map(
    (i) =>
      (
        i as unknown as {
          requirement: { university_id: string | null; standard_code: string | null };
        }
      ).requirement,
  );
  check(
    "a new accreditation gets all seven standard certificates",
    STD_CODES.every((c) => reqs.some((r) => r.standard_code === c)),
  );
  check(
    "a residence serving University B does not get University A's additions",
    !reqs.some((r) => r.university_id === uniA.id),
  );
} finally {
  for (const fn of cleanup) {
    try {
      await fn();
    } catch {
      /* best effort */
    }
  }
}
if (failed) process.exit(1);
console.log("All checks passed");
