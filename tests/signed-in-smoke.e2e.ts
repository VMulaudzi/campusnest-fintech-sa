/**
 * Signed-in smoke test: seeds a student and a super-admin account, then drives
 * a real browser through the student portal, admin console, and bulk accounts.
 *
 *   bun tests/signed-in-smoke.e2e.ts
 */
import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const APP_URL = process.env.APP_URL ?? "http://localhost:8080";
const SUPABASE_URL = process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("FAIL  VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const password = `Smoke-${crypto.randomUUID()}`;
const studentEmail = `smoke-student-${stamp}@grow-link-test.local`;
const adminEmail = `smoke-admin-${stamp}@grow-link-test.local`;

const cleanup: Array<() => Promise<unknown>> = [];

async function main() {
  const { data: stu, error: e1 } = await admin.auth.admin.createUser({
    email: studentEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Smoke Test Student", role_requested: "student" },
  });
  if (e1) throw e1;
  const studentId = stu.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(studentId));
  await admin.from("user_roles").delete().eq("user_id", studentId);

  const { data: adm, error: e2 } = await admin.auth.admin.createUser({
    email: adminEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Smoke Test Admin", role_requested: "super_admin" },
  });
  if (e2) throw e2;
  const adminId = adm.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(adminId));

  const { error: e3 } = await admin
    .from("user_roles")
    .upsert({ user_id: adminId, role: "super_admin" }, { onConflict: "user_id,role" });
  if (e3) throw e3;
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", adminId));

  const run = spawnSync("python3", [join(import.meta.dir, "signed-in-smoke.py")], {
    stdio: "inherit",
    env: {
      ...process.env,
      APP_URL,
      TEST_STUDENT_EMAIL: studentEmail,
      TEST_ADMIN_EMAIL: adminEmail,
      TEST_PASSWORD: password,
    },
  });
  return run.status ?? 1;
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (err) {
  console.error("FAIL  test crashed —", err);
  exitCode = 1;
} finally {
  for (const fn of cleanup.reverse()) {
    try {
      await fn();
    } catch (err) {
      console.warn("cleanup warning:", err);
    }
  }
  console.log("fixtures cleaned up");
}
process.exit(exitCode);
