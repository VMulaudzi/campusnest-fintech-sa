/**
 * End-to-end test: the emailed magic link always returns the student to the
 * accommodation application form (/portal/housing/apply) after sign-in.
 *
 * Three layers:
 *   1. the real emailed link — admin.generateLink with the public site origin
 *      keeps /portal/housing/apply as its redirect target (this is the exact
 *      URL a student clicks in their inbox)
 *   2. the sign-in wall the student hits from the apply page requests a magic
 *      link whose redirect_to points back at the application form
 *   3. consuming the link's token lands an authenticated session on the
 *      application form, and it survives a reload
 *
 * Layers 2 and 3 run in Chromium via tests/magic-link-apply-return.py. The
 * browser leg runs against the local dev origin, so the session handed to the
 * browser is minted here from the same one-time magic-link token the email
 * carries (GoTrue only redirects to allow-listed origins, which excludes
 * localhost, so the final hop is replayed locally with that session).
 *
 * Run with:  bun run test:magic-link-apply
 * Requires the dev server on http://localhost:8080 (override with APP_URL).
 */
import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY!;
const APP_URL = (process.env.APP_URL ?? "http://localhost:8080").replace(/\/$/, "");
const PUBLIC_ORIGIN = (process.env.PUBLIC_APP_URL ?? "https://campusnest-fintech-sa.lovable.app").replace(/\/$/, "");
const APPLY_PATH = "/portal/housing/apply";

if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
  throw new Error("Missing backend env vars (URL / service role key / anon key)");
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const password = `Test-${crypto.randomUUID()}`;
const studentEmail = `magiclink-student-${stamp}@grow-link-test.local`;

const cleanup: Array<() => Promise<unknown>> = [];
let failed = false;

function check(name: string, passed: boolean, detail = "") {
  if (!passed) failed = true;
  console.log(`${passed ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  const { data, error } = await admin.auth.admin.createUser({
    email: studentEmail,
    password,
    email_confirm: true,
    user_metadata: { full_name: "MagicLink Student", role_requested: "student" },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  await admin
    .from("user_roles")
    .upsert({ user_id: userId, role: "student" }, { onConflict: "user_id,role", ignoreDuplicates: true });

  // 1. the exact link a student receives in their sign-in email
  const emailed = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: studentEmail,
    options: { redirectTo: `${PUBLIC_ORIGIN}${APPLY_PATH}` },
  });
  if (emailed.error) throw emailed.error;
  const actionLink = emailed.data.properties?.action_link ?? "";
  const redirectTo = emailed.data.properties?.redirect_to ?? "";
  check(
    "emailed magic link redirects to the application form",
    redirectTo === `${PUBLIC_ORIGIN}${APPLY_PATH}`,
    redirectTo || "(none)",
  );
  check(
    "action_link carries the application form as redirect_to",
    decodeURIComponent(actionLink).includes(APPLY_PATH),
    actionLink.slice(0, 120),
  );

  // Mint the session the link would hand back, using its one-time OTP, so the
  // browser leg can replay the final hop on the local dev origin.
  const otp = emailed.data.properties?.email_otp;
  if (!otp) throw new Error("No email_otp returned for the magic link");
  const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false } });
  const verified = await anon.auth.verifyOtp({ email: studentEmail, token: otp, type: "magiclink" });
  if (verified.error) throw verified.error;
  check("magic-link token exchanges for a session", Boolean(verified.data.session));

  const run = spawnSync("python3", [join(import.meta.dir, "magic-link-apply-return.py")], {
    stdio: "inherit",
    env: {
      ...process.env,
      APP_URL,
      TEST_STORAGE_KEY: `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`,
      TEST_SESSION_JSON: JSON.stringify(verified.data.session),
      TEST_STUDENT_EMAIL: studentEmail,
      TEST_PASSWORD: password,
    },
  });
  if (run.status !== 0) {
    failed = true;
    console.error("Magic-link apply-return browser checks failed");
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
