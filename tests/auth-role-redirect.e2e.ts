/**
 * End-to-end test: role-based landing after sign-in at /auth.
 *
 * Creates two real accounts (a student with no admin role, and a staff member
 * with `campus_admin`), signs each one in through the real /auth form in a
 * headless browser, and asserts where the app lands:
 *   - student  -> /portal        (NOT /admin/dashboard)
 *   - staff    -> /admin/dashboard
 *
 * It also re-visits /auth while signed in as the student to prove the
 * already-signed-in beforeLoad redirect honours the same role rule.
 *
 * Run with:  bun run test:auth-role-redirect
 * Requires the dev server on http://localhost:8080 (override with APP_URL)
 * and Playwright's Chromium (the sandbox ships it for python; this script
 * drives it through the python runner in tests/auth-role-redirect.py).
 *
 * All fixtures are created with the service role and removed at the end.
 */
import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const APP_URL = process.env.APP_URL ?? "http://localhost:8080";

if (!SUPABASE_URL || !SERVICE_KEY) {
  throw new Error("Missing backend env vars (URL / service role key)");
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const password = `Test-${crypto.randomUUID()}`;
const studentEmail = `redirect-student-${stamp}@grow-link-test.local`;
const staffEmail = `redirect-staff-${stamp}@grow-link-test.local`;

const cleanup: Array<() => Promise<unknown>> = [];

async function main() {
  // ---------- fixtures ----------
  const { data: studentUser, error: e1 } = await admin.auth.admin.createUser({
    email: studentEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Redirect Test Student", role_requested: "student" },
  });
  if (e1) throw e1;
  const studentUserId = studentUser.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(studentUserId));

  const { data: staffUser, error: e2 } = await admin.auth.admin.createUser({
    email: staffEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Redirect Test Staff", role_requested: "campus_admin" },
  });
  if (e2) throw e2;
  const staffUserId = staffUser.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(staffUserId));

  // The student must have NO admin-console role; the staff member gets one.
  await admin.from("user_roles").delete().eq("user_id", studentUserId);
  const { error: e3 } = await admin
    .from("user_roles")
    .upsert({ user_id: staffUserId, role: "campus_admin" }, { onConflict: "user_id,role" });
  if (e3) throw e3;
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", staffUserId));

  const roles = await admin.from("user_roles").select("role").eq("user_id", studentUserId);
  if ((roles.data ?? []).length > 0) {
    throw new Error(`Student fixture unexpectedly has roles: ${JSON.stringify(roles.data)}`);
  }

  // ---------- drive the real browser ----------
  const run = spawnSync(
    "python3",
    [join(import.meta.dir, "auth-role-redirect.py")],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        APP_URL,
        TEST_STUDENT_EMAIL: studentEmail,
        TEST_STAFF_EMAIL: staffEmail,
        TEST_PASSWORD: password,
      },
    },
  );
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
