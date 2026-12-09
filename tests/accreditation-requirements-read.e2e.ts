/**
 * Accreditation checklist access test.
 *
 * The requirement list behind every accreditation checklist must be readable
 * by any signed-in role that opens an application (provider, university
 * accreditor), while only super admins can change it.
 *
 * Run with:  bun tests/accreditation-requirements-read.e2e.ts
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
const users: string[] = [];

async function signedIn(role: string) {
  const email = `acc-req-${role}-${Date.now()}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  users.push(data.user!.id);
  await admin.from("user_roles").insert({ user_id: data.user!.id, role });
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  await c.auth.signInWithPassword({ email, password });
  return c;
}

try {
  const { count: total } = await admin
    .from("accreditation_requirements")
    .select("id", { count: "exact", head: true })
    .eq("active", true);
  for (const role of ["accommodation_provider", "university_staff"]) {
    const c = await signedIn(role);
    const { data, error } = await c
      .from("accreditation_requirements")
      .select("id")
      .eq("active", true);
    check(
      `${role} can read the checklist requirements`,
      !error && (data ?? []).length === total && (total ?? 0) > 0,
      error?.message ?? `got ${(data ?? []).length} of ${total}`,
    );
    const { data: changed } = await c
      .from("accreditation_requirements")
      .update({ title: "hacked" })
      .eq("code", "FIRE-CERT")
      .select("id");
    check(`${role} cannot change a requirement`, (changed ?? []).length === 0);
  }
  const anon = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data: anonRows } = await anon.from("accreditation_requirements").select("id").limit(1);
  check("signed-out visitors cannot read requirements", (anonRows ?? []).length === 0);
} finally {
  for (const u of users) {
    await admin.from("user_roles").delete().eq("user_id", u);
    await admin.auth.admin.deleteUser(u);
  }
}
if (failed) process.exit(1);
