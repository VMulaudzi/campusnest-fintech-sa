/**
 * Wi-Fi coverage at 4 points (accreditation checklist item ICT-01, answer type wifi_points).
 *
 * - University staff record speed tests at 4 points; the item stays Pending until all 4 are in.
 * - Every point at or above the minimum (10 Mbps) = Compliant; any point below = Non-compliant.
 * - The landlord can see the readings but cannot add or change them.
 * - Staff from another university cannot see or add readings.
 *
 * Run with:  bun tests/accreditation-wifi-points.e2e.ts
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
const cleanup: Array<() => Promise<unknown>> = [];
const stamp = Date.now();

async function must<T>(
  p: PromiseLike<{ data: T; error: { message: string } | null }>,
  what: string,
): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

async function signedIn(
  role: string,
  universityId?: string,
): Promise<{ c: SupabaseClient; uid: string }> {
  const email = `acc-wifi-${role}-${stamp}-${Math.random().toString(36).slice(2, 6)}@grow-link-test.local`;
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
  return { c, uid };
}

try {
  const uniA = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Wifi Uni A ${stamp}` } as never)
      .select("id")
      .single(),
    "uni A",
  )) as { id: string };
  const uniB = (await must(
    admin
      .from("universities")
      .insert({ name: `ZZ Wifi Uni B ${stamp}` } as never)
      .select("id")
      .single(),
    "uni B",
  )) as { id: string };
  cleanup.push(() => admin.from("universities").delete().in("id", [uniA.id, uniB.id]));
  const staffA = await signedIn("university_staff", uniA.id);
  const staffB = await signedIn("university_staff", uniB.id);
  const landlord = await signedIn("accommodation_provider");

  const res = (await must(
    admin
      .from("accommodations")
      .insert({ name: `ZZ Wifi Res ${stamp}`, owner_user_id: landlord.uid } as never)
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

  const app = (await must(
    admin
      .from("accreditation_applications")
      .insert({ accommodation_id: res.id, status: "draft" } as never)
      .select("id")
      .single(),
    "app",
  )) as { id: string };
  cleanup.unshift(() => admin.from("accreditation_applications").delete().eq("id", app.id));

  const req = (await must(
    admin.from("accreditation_requirements").select("id, min_value").eq("code", "ICT-01").single(),
    "ICT-01",
  )) as { id: string; min_value: number };
  check(
    "Wi-Fi coverage asks for 10 Mbps at every point",
    Number(req.min_value) === 10,
    String(req.min_value),
  );
  const status = async () =>
    (await must(
      admin
        .from("accreditation_checklist_items")
        .select("status, provided_value")
        .eq("application_id", app.id)
        .eq("requirement_id", req.id)
        .single(),
      "item",
    )) as { status: string; provided_value: number | null };
  check("a new accreditation gets the Wi-Fi item", !!(await status()));

  const row = (n: number, mbps: number) => ({
    application_id: app.id,
    point_no: n,
    location: `Point ${n}`,
    download_mbps: mbps,
    upload_mbps: 5,
    ping_ms: 20,
  });

  const ll = await landlord.c.from("accreditation_wifi_tests").insert(row(1, 50) as never);
  check("landlord cannot add a Wi-Fi reading", !!ll.error);

  const other = await staffB.c.from("accreditation_wifi_tests").insert(row(1, 50) as never);
  check("staff from another university cannot add a reading", !!other.error);

  const three = await staffA.c
    .from("accreditation_wifi_tests")
    .insert([row(1, 50), row(2, 30), row(3, 12)] as never);
  check("university staff can record readings", !three.error, three.error?.message);
  check("item stays Pending with only 3 of 4 points", (await status()).status === "pending");

  await must(staffA.c.from("accreditation_wifi_tests").insert(row(4, 9.5) as never), "point 4");
  const s1 = await status();
  check(
    "one point below 10 Mbps makes the item Non-compliant",
    s1.status === "non_compliant" && Number(s1.provided_value) === 9.5,
    JSON.stringify(s1),
  );

  const manual = await staffA.c
    .from("accreditation_checklist_items")
    .update({ status: "compliant" } as never)
    .eq("application_id", app.id)
    .eq("requirement_id", req.id);
  check(
    "staff cannot override the calculated result by hand",
    !manual.error && (await status()).status === "non_compliant",
    manual.error?.message,
  );

  await must(
    staffA.c
      .from("accreditation_wifi_tests")
      .update({ download_mbps: 10 } as never)
      .eq("application_id", app.id)
      .eq("point_no", 4),
    "fix point 4",
  );
  check(
    "all 4 points at 10 Mbps or more makes it Compliant",
    (await status()).status === "compliant",
  );

  const seen = await landlord.c
    .from("accreditation_wifi_tests")
    .select("id")
    .eq("application_id", app.id);
  check("landlord can see the readings", (seen.data ?? []).length === 4, seen.error?.message);
  const hidden = await staffB.c
    .from("accreditation_wifi_tests")
    .select("id")
    .eq("application_id", app.id);
  check("other university's staff cannot see the readings", (hidden.data ?? []).length === 0);

  const tooMany = await staffA.c.from("accreditation_wifi_tests").insert(row(5, 40) as never);
  check("only 4 points can be recorded", !!tooMany.error);

  await must(
    staffA.c
      .from("accreditation_wifi_tests")
      .delete()
      .eq("application_id", app.id)
      .eq("point_no", 2),
    "clear point 2",
  );
  check("clearing a point puts the item back to Pending", (await status()).status === "pending");
} catch (e) {
  failed++;
  console.error("ERROR", e);
} finally {
  for (const fn of cleanup) {
    try {
      await fn();
    } catch {
      /* ignore */
    }
  }
}
console.log(failed ? `${failed} check(s) failed` : "All checks passed");
process.exit(failed ? 1 : 0);
