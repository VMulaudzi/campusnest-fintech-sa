/**
 * University commercial terms (placement-fee share, billing, management fee) stay private.
 *
 * - Anyone can read a university's public details (name etc.), but never its commercial columns.
 * - university_commercial_terms() returns the fee share only to Grow-Link admins, finance and that
 *   university's own staff.
 * - University staff can still save their own fee share.
 *
 * Run with:  bun tests/university-terms-privacy.e2e.ts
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
async function user(label: string, role: string, universityId?: string): Promise<SupabaseClient> {
  const email = `uni-terms-${label}-${stamp}@grow-link-test.local`;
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
  const s = await c.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  return c;
}
type Terms = { university_id: string; credit_share_percent: number };

try {
  const uniA = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Terms Uni A ${stamp}`, credit_share_percent: 12 } as never)
      .select("id")
      .single(),
    "uni A",
  )) as { id: string };
  const uniB = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Terms Uni B ${stamp}`, credit_share_percent: 7 } as never)
      .select("id")
      .single(),
    "uni B",
  )) as { id: string };
  cleanup.push(() => admin.from("universities").delete().in("id", [uniA.id, uniB.id]));

  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  const pub = await anon.from("universities").select("id, name").eq("id", uniA.id);
  check(
    "visitors still see a university's name",
    !pub.error && (pub.data ?? []).length === 1,
    pub.error?.message,
  );
  for (const col of [
    "credit_share_percent",
    "credit_share_notes",
    "billing_mode",
    "management_fee_percent",
    "submitted_by",
  ]) {
    const r = await anon.from("universities").select(`id, ${col}`).eq("id", uniA.id);
    check(`visitors cannot read ${col}`, !!r.error, JSON.stringify(r.data));
  }
  const anonRpc = await anon.rpc("university_commercial_terms" as never);
  check(
    "visitors cannot call the commercial-terms check",
    !!anonRpc.error || ((anonRpc.data ?? []) as Terms[]).length === 0,
  );

  const student = await user("student", "student");
  const sCol = await student
    .from("universities")
    .select("id, credit_share_percent")
    .eq("id", uniA.id);
  check("a student cannot read the fee share column", !!sCol.error);
  const sRpc = await student.rpc("university_commercial_terms" as never);
  check(
    "a student gets no commercial terms",
    !sRpc.error && ((sRpc.data ?? []) as Terms[]).length === 0,
    sRpc.error?.message,
  );

  const staffA = await user("staffA", "university_staff", uniA.id);
  const aRpc = await staffA.rpc("university_commercial_terms" as never);
  const aRows = (aRpc.data ?? []) as Terms[];
  check(
    "university staff see their own fee share",
    aRows.some((t) => t.university_id === uniA.id && Number(t.credit_share_percent) === 12),
    aRpc.error?.message,
  );
  check(
    "university staff never see another university's fee share",
    !aRows.some((t) => t.university_id === uniB.id),
  );
  const upd = await staffA
    .from("universities")
    .update({ credit_share_percent: 15 } as never)
    .eq("id", uniA.id);
  const after = await admin
    .from("universities")
    .select("credit_share_percent")
    .eq("id", uniA.id)
    .single();
  check(
    "university staff can still save their own fee share",
    !upd.error &&
      Number((after.data as { credit_share_percent: number } | null)?.credit_share_percent) === 15,
    upd.error?.message,
  );

  const sa = await user("sa", "super_admin");
  const saRows = ((await sa.rpc("university_commercial_terms" as never)).data ?? []) as Terms[];
  check(
    "super admins see every university's fee share",
    [uniA.id, uniB.id].every((id) => saRows.some((t) => t.university_id === id)),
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
console.log(failed ? `\n${failed} check(s) failed` : "\nAll university-terms checks passed");
process.exit(failed ? 1 : 0);
