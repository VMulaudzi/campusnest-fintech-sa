/**
 * End-to-end test: a deleted opportunity renders a proper 404 detail page in a
 * real browser, for an anonymous visitor and for a signed-in student.
 *
 * Flow:
 *   1. create an employer + org, publish a listing, create a student account
 *   2. confirm the student can load the live detail page in the browser
 *   3. delete the listing as its owner
 *   4. assert both an anonymous visitor and the signed-in student get
 *      HTTP 404 and the rendered "Opportunity not available" not-found page
 *      (title/heading, noindex meta, no listing content leaked)
 *
 * The browser half lives in tests/opportunity-detail-404-browser.py; this file
 * owns fixtures, deletion and teardown and passes ids/credentials by env.
 *
 * Run with:  bun run test:opportunity-detail-404-browser
 * Requires the dev server on http://localhost:8080 (override with APP_URL).
 */
import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_ANON_KEY!;
const APP_URL = process.env.APP_URL ?? "http://localhost:8080";

if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
  throw new Error("Missing backend env vars (URL / service role / publishable key)");
}

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const password = `Test-${crypto.randomUUID()}`;
const ownerEmail = `detail404-owner-${stamp}@grow-link-test.local`;
const studentEmail = `detail404-student-${stamp}@grow-link-test.local`;
const listingTitle = `Detail 404 Browser Listing ${stamp}`;

const cleanup: Array<() => Promise<unknown>> = [];
let failed = false;

async function makeUser(email: string, fullName: string, role: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role_requested: role },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  await admin.from("user_roles").upsert(
    { user_id: userId, role },
    { onConflict: "user_id,role", ignoreDuplicates: true },
  );
  return userId;
}

async function main() {
  const ownerId = await makeUser(ownerEmail, "Detail404 Owner", "employer");
  await makeUser(studentEmail, "Detail404 Student", "student");

  const { data: org, error: orgErr } = await admin
    .from("employer_orgs")
    .insert({
      name: `Detail404 Org ${stamp}`,
      owner_user_id: ownerId,
      is_verified: true,
      contact_email: `detail404-org-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (orgErr) throw orgErr;
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", org.id));

  const owner = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: signInErr } = await owner.auth.signInWithPassword({
    email: ownerEmail,
    password,
  });
  if (signInErr) throw signInErr;

  const { data: listing, error: insErr } = await owner
    .from("opportunities")
    .insert({
      type: "internship",
      title: listingTitle,
      provider_org: "Detail404 Co",
      description: "browser 404 fixture listing",
      source: "employer",
      is_active: true,
      posted_by: ownerId,
      employer_id: org.id,
    })
    .select("id")
    .single();
  if (insErr) throw insErr;
  const id = listing.id as string;
  cleanup.push(() => admin.from("opportunities").delete().eq("id", id));

  // ---------- browser: page is live for the student ----------
  const runBrowser = (phase: "live" | "deleted") =>
    spawnSync(
      "python3",
      [join(import.meta.dir, "opportunity-detail-404-browser.py")],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          APP_URL,
          TEST_PHASE: phase,
          TEST_OPPORTUNITY_ID: id,
          TEST_OPPORTUNITY_TITLE: listingTitle,
          TEST_STUDENT_EMAIL: studentEmail,
          TEST_PASSWORD: password,
        },
      },
    );

  const live = runBrowser("live");
  if (live.status !== 0) {
    failed = true;
    console.error("Live-page browser checks failed");
  }

  // ---------- delete as the owner ----------
  const { error: delErr } = await owner.from("opportunities").delete().eq("id", id);
  if (delErr) throw delErr;
  const { data: stillThere } = await admin
    .from("opportunities")
    .select("id")
    .eq("id", id)
    .maybeSingle();
  console.log(`${stillThere ? "FAIL" : "PASS"}  listing row is deleted`);
  if (stillThere) failed = true;

  await owner.auth.signOut();

  // ---------- browser: 404 for anonymous + student ----------
  const deleted = runBrowser("deleted");
  if (deleted.status !== 0) {
    failed = true;
    console.error("Deleted-page browser checks failed");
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
