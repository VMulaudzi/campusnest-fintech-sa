/**
 * End-to-end test: navigation history (Go Back trail + scroll restoration)
 * across public, authenticated and auth-gated routes in a real browser.
 *
 * Flow:
 *   1. create a confirmed student account
 *   2. run tests/nav-history-browser.py, which drives Chromium through:
 *      public page -> gated route bounce to /auth -> sign in -> authenticated
 *      browsing -> browser back, asserting the persisted trail skips auth
 *      screens and scroll offsets are restored after redirects
 *   3. delete the fixture account
 *
 * Run with:  bun run test:nav-history
 * Requires the dev server on http://localhost:8080 (override with APP_URL).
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
const studentEmail = `navhistory-student-${stamp}@grow-link-test.local`;

const cleanup: Array<() => Promise<unknown>> = [];
let failed = false;

async function main() {
  const { data, error } = await admin.auth.admin.createUser({
    email: studentEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: "NavHistory Student", role_requested: "student" },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  await admin
    .from("user_roles")
    .upsert({ user_id: userId, role: "student" }, { onConflict: "user_id,role", ignoreDuplicates: true });

  const run = spawnSync("python3", [join(import.meta.dir, "nav-history-browser.py")], {
    stdio: "inherit",
    env: {
      ...process.env,
      APP_URL,
      TEST_STUDENT_EMAIL: studentEmail,
      TEST_PASSWORD: password,
    },
  });
  if (run.status !== 0) {
    failed = true;
    console.error("Nav-history browser checks failed");
  }
}

main()
  .catch((e) => {
    failed = true;
    console.error("Test harness error:", e instanceof Error ? e.message : e);
  })
  .finally(async () => {
    for (const fn of cleanup.reverse()) {
      try {
        await fn();
      } catch {
        /* best effort */
      }
    }
    console.log(failed ? "\nSUITE FAILED" : "\nSUITE PASSED");
    process.exit(failed ? 1 : 0);
  });
