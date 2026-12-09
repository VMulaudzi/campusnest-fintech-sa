/**
 * Who can read the accreditation checklist list (accreditation_requirements).
 *
 * - Students (and other unrelated roles) read nothing.
 * - University housing staff read the standard checklist and their own university's additions,
 *   never another university's additions for residences they don't serve.
 * - A residence owner reads the items on their own residence's checklist, including a university's additions.
 * - Super admins read everything.
 *
 * Run with:  bun tests/accreditation-requirements-access.e2e.ts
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
  role: string | null,
  universityId?: string,
): Promise<{ c: SupabaseClient; uid: string }> {
  const email = `acc-req-${label}-${stamp}@grow-link-test.local`;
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
  await admin.from("user_roles").delete().eq("user_id", uid);
  if (role) await must(admin.from("user_roles").insert({ user_id: uid, role } as never), "role");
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
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return { c, uid };
}
const ids = async (c: SupabaseClient) => {
  const { data, error } = await c.from("accreditation_requirements").select("id");
  return { ids: new Set(((data ?? []) as { id: string }[]).map((r) => r.id)), error };
};

try {
  const uniA = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Req Uni A ${stamp}` } as never)
      .select("id")
      .single(),
    "uni A",
  )) as { id: string };
  const uniB = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Req Uni B ${stamp}` } as never)
      .select("id")
      .single(),
    "uni B",
  )) as { id: string };
  cleanup.push(() => admin.from("universities").delete().in("id", [uniA.id, uniB.id]));

  const addA = (await must(
    admin
      .from("accreditation_requirements")
      .insert({
        code: `ZZRA-${stamp}`,
        title: "Uni A only item",
        category: "Safety",
        university_id: uniA.id,
      } as never)
      .select("id")
      .single(),
    "addition A",
  )) as { id: string };
  cleanup.unshift(() => admin.from("accreditation_requirements").delete().eq("id", addA.id));

  const student = await user("student", "student");
  const funder = await user("funder", "funder");
  const staffA = await user("staffA", "university_staff", uniA.id);
  const staffB = await user("staffB", "university_staff", uniB.id);
  const owner = await user("owner", null);
  const sa = await user("sa", "super_admin");

  // Residence owned by `owner`, serving University A, with an application (checklist seeded by trigger incl. A's addition).
  const res = (await must(
    admin
      .from("accommodations")
      .insert({ name: `ZZ Req Res ${stamp}`, owner_user_id: owner.uid } as never)
      .select("id")
      .single(),
    "res",
  )) as { id: string };
  cleanup.push(() => admin.from("accommodations").delete().eq("id", res.id));
  await must(
    admin
      .from("accommodation_universities")
      .insert({ accommodation_id: res.id, university_id: uniA.id } as never),
    "link",
  );
  cleanup.unshift(() =>
    admin.from("accommodation_universities").delete().eq("accommodation_id", res.id),
  );
  const app = (await must(
    admin
      .from("accreditation_applications")
      .insert({ accommodation_id: res.id } as never)
      .select("id")
      .single(),
    "app",
  )) as { id: string };
  cleanup.unshift(() => admin.from("accreditation_applications").delete().eq("id", app.id));
  const { data: seeded } = await admin
    .from("accreditation_checklist_items")
    .select("requirement_id")
    .eq("application_id", app.id);
  const onChecklist = new Set((seeded ?? []).map((r) => r.requirement_id as string));
  check("setup: University A's addition is on the residence's checklist", onChecklist.has(addA.id));

  const std = await admin
    .from("accreditation_requirements")
    .select("id")
    .is("university_id", null)
    .eq("active", true);
  const stdIds = (std.data ?? []).map((r) => r.id as string);

  for (const [label, u] of [
    ["student", student],
    ["funder", funder],
  ] as const) {
    const r = await ids(u.c);
    check(
      `a ${label} cannot read the accreditation checklist list`,
      r.ids.size === 0,
      `${r.ids.size} rows ${r.error?.message ?? ""}`,
    );
  }

  const a = await ids(staffA.c);
  check(
    "university staff read the standard checklist",
    stdIds.every((id) => a.ids.has(id)),
    `${a.ids.size}`,
  );
  check("university staff read their own university's additions", a.ids.has(addA.id));

  const b = await ids(staffB.c);
  check("another university's staff cannot read University A's additions", !b.ids.has(addA.id));
  check(
    "another university's staff still read the standard checklist",
    stdIds.every((id) => b.ids.has(id)),
  );

  const o = await ids(owner.c);
  check(
    "the residence owner reads every item on their own checklist",
    [...onChecklist].every((id) => o.ids.has(id)),
    `${o.ids.size}/${onChecklist.size}`,
  );
  check(
    "the residence owner reads nothing beyond their checklist",
    [...o.ids].every((id) => onChecklist.has(id)),
  );

  const s = await ids(sa.c);
  check(
    "super admins read everything, including additions",
    s.ids.has(addA.id) && stdIds.every((id) => s.ids.has(id)),
  );

  const embed = await owner.c
    .from("accreditation_checklist_items")
    .select("id, requirement:accreditation_requirements(title)")
    .eq("application_id", app.id);
  const rows = (embed.data ?? []) as unknown as { requirement: { title: string } | null }[];
  check(
    "the owner's checklist still shows every item's title",
    rows.length > 0 && rows.every((r) => !!r.requirement?.title),
    embed.error?.message,
  );
} catch (e) {
  failed++;
  console.error("ERROR", e);
} finally {
  for (const fn of cleanup) {
    try {
      await fn();
    } catch {
      /* best effort */
    }
  }
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll requirement-access checks passed");
process.exit(failed ? 1 : 0);
