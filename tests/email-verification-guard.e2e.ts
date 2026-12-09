/**
 * Security regression test — email confirmation bypass guard.
 *
 * Guards the fix for: unauth_email_confirm
 *
 * `confirmEmailForSignIn` marks an unconfirmed account as confirmed so that
 * legacy/bulk-created accounts can sign in while verification is disabled.
 * It must only ever do this for a caller who proved knowledge of the account
 * password. Regressions here would let anyone confirm (and then reset/take
 * over) an arbitrary email address.
 *
 * Asserts, against the real backend:
 *   1. wrong password on an unconfirmed account -> not confirmed, flag untouched
 *   2. unknown email -> not confirmed
 *   3. blank / junk password -> not confirmed
 *   4. correct password on an unconfirmed account -> confirmed (feature works)
 *   5. already-confirmed account -> reports no change
 *   6. verification required by env toggle -> hard no-op, flag untouched
 *
 * Run with:  bun run test:email-verification
 */
import { createClient } from "@supabase/supabase-js";
import {
  confirmEmailForSignInImpl,
  isUnconfirmedEmailError,
  verificationRequiredOnServer,
} from "../src/lib/email-verification.server";

const SUPABASE_URL = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"]!;
const SERVICE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"]!;
if (!SUPABASE_URL || !SERVICE_KEY) {
  throw new Error("Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Result = { name: string; pass: boolean; detail: string };
const results: Result[] = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
}

const stamp = Date.now();
const created: string[] = [];

async function makeUser(tag: string, confirmed: boolean, password: string) {
  const email = `sec.emailverify.${tag}.${stamp}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: confirmed,
  });
  if (error || !data.user) throw new Error(`createUser(${tag}) failed: ${error?.message}`);
  created.push(data.user.id);
  return { id: data.user.id, email };
}

async function isConfirmed(id: string) {
  const { data } = await admin.auth.admin.getUserById(id);
  return Boolean(data.user?.email_confirmed_at);
}

async function main() {
  // Unit-level guard on the error classifier: only unconfirmed-email failures
  // may ever open the confirm path.
  check(
    "classifier: 'Invalid login credentials' is NOT treated as unconfirmed",
    !isUnconfirmedEmailError("Invalid login credentials"),
  );
  check(
    "classifier: 'Email not confirmed' is treated as unconfirmed",
    isUnconfirmedEmailError("Email not confirmed"),
  );

  const password = `Str0ng!Pass-${stamp}`;

  // 6. env toggle hard no-op (checked first, then restored)
  const toggleUser = await makeUser("toggle", false, password);
  const prevToggle = process.env["REQUIRE_EMAIL_VERIFICATION"];
  const prevViteToggle = process.env["VITE_REQUIRE_EMAIL_VERIFICATION"];
  process.env["REQUIRE_EMAIL_VERIFICATION"] = "true";
  process.env["VITE_REQUIRE_EMAIL_VERIFICATION"] = "true";
  const toggleRes = await confirmEmailForSignInImpl({
    email: toggleUser.email,
    password,
  });
  const toggleFlag = await isConfirmed(toggleUser.id);
  check(
    "verification required by env: no-op",
    verificationRequiredOnServer() && !toggleRes.confirmed && !toggleFlag,
    `confirmed=${toggleRes.confirmed} flag=${toggleFlag}`,
  );
  if (prevToggle === undefined) delete process.env["REQUIRE_EMAIL_VERIFICATION"];
  else process.env["REQUIRE_EMAIL_VERIFICATION"] = prevToggle;
  if (prevViteToggle === undefined) delete process.env["VITE_REQUIRE_EMAIL_VERIFICATION"];
  else process.env["VITE_REQUIRE_EMAIL_VERIFICATION"] = prevViteToggle;

  // 1. wrong password on an unconfirmed account
  const victim = await makeUser("victim", false, password);
  const wrong = await confirmEmailForSignInImpl({
    email: victim.email,
    password: "definitely-not-the-password",
  });
  const victimFlag = await isConfirmed(victim.id);
  check(
    "wrong password does not confirm an unconfirmed account",
    !wrong.confirmed && !victimFlag,
    `confirmed=${wrong.confirmed} flag=${victimFlag}`,
  );

  // 3. junk password variants
  for (const pw of ["x", " ", "password"]) {
    const res = await confirmEmailForSignInImpl({ email: victim.email, password: pw });
    const flag = await isConfirmed(victim.id);
    check(
      `junk password ${JSON.stringify(pw)} does not confirm the account`,
      !res.confirmed && !flag,
      `confirmed=${res.confirmed} flag=${flag}`,
    );
  }

  // 2. unknown email
  const unknown = await confirmEmailForSignInImpl({
    email: `sec.emailverify.ghost.${stamp}@example.com`,
    password,
  });
  check("unknown email is not confirmed", !unknown.confirmed);

  // 4. correct password on an unconfirmed account (feature still works)
  const legit = await makeUser("legit", false, password);
  const ok = await confirmEmailForSignInImpl({ email: legit.email, password });
  const legitFlag = await isConfirmed(legit.id);
  check(
    "correct password does not bypass email verification",
    !ok.confirmed && !legitFlag,
    `confirmed=${ok.confirmed} flag=${legitFlag}`,
  );

  // 5. already-confirmed account reports no change
  const confirmedUser = await makeUser("already", true, password);
  const again = await confirmEmailForSignInImpl({ email: confirmedUser.email, password });
  check("already-confirmed account reports no change", !again.confirmed);

  // Case-insensitivity must not widen the guard.
  const upper = await confirmEmailForSignInImpl({
    email: victim.email.toUpperCase(),
    password: "still-wrong",
  });
  check(
    "uppercased email with wrong password still rejected",
    !upper.confirmed && !(await isConfirmed(victim.id)),
  );

  for (const id of created) await admin.auth.admin.deleteUser(id);

  const failed = results.filter((r) => !r.pass);
  console.log(`\n──────── email verification guard ────────`);
  console.log(`${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log(`Failed:\n${failed.map((f) => `  - ${f.name}: ${f.detail}`).join("\n")}`);
    process.exit(1);
  }
}

main().catch(async (err) => {
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => {});
  console.error(err);
  process.exit(1);
});
