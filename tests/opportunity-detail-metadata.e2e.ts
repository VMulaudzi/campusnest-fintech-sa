/**
 * End-to-end test: per-opportunity head metadata on /opportunities/$id.
 *
 * Publishes two listings as a real employer — one visible (is_active = true)
 * and one hidden (is_active = false) — then loads each detail page in a real
 * browser as a signed-in student and asserts:
 *
 *   visible listing -> title / description / og:* / twitter:* / canonical /
 *                      JSON-LD JobPosting all reflect THAT listing, and the
 *                      canonical + og:url self-reference the page
 *   hidden listing  -> the not-found boundary renders, the title says the
 *                      listing is unavailable, robots is noindex, and none of
 *                      the listing's own metadata leaks
 *
 * The browser half lives in tests/opportunity-detail-metadata.py; this file
 * owns fixtures and teardown and passes ids/credentials through the env.
 *
 * Run with:  bun run test:opportunity-detail-metadata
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
const ownerEmail = `oppmeta-owner-${stamp}@grow-link-test.local`;
const studentEmail = `oppmeta-student-${stamp}@grow-link-test.local`;

const visibleTitle = `Metadata Visible Listing ${stamp}`;
const hiddenTitle = `Metadata Hidden Listing ${stamp}`;
const providerOrg = `Metadata Provider ${stamp}`;
const description =
  "Graduate data analyst internship supporting the Grow-Link student opportunity hub.";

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
  const ownerId = await makeUser(ownerEmail, "Metadata Owner", "employer");
  await makeUser(studentEmail, "Metadata Student", "student");

  const { data: org, error: orgErr } = await admin
    .from("employer_orgs")
    .insert({
      name: `Metadata Org ${stamp}`,
      owner_user_id: ownerId,
      is_verified: true,
      contact_email: `oppmeta-org-${stamp}@grow-link-test.local`,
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

  const base = {
    type: "internship",
    provider_org: providerOrg,
    description,
    source: "employer",
    posted_by: ownerId,
    employer_id: org.id,
    sector: "Technology",
    province: "Gauteng",
    location: "Johannesburg",
  };

  const { data: rows, error: insErr } = await owner
    .from("opportunities")
    .insert([
      { ...base, title: visibleTitle, is_active: true },
      { ...base, title: hiddenTitle, is_active: false },
    ])
    .select("id, title, is_active");
  if (insErr) throw insErr;
  for (const r of rows ?? []) cleanup.push(() => admin.from("opportunities").delete().eq("id", r.id));

  const visible = rows!.find((r) => r.is_active)!;
  const hidden = rows!.find((r) => !r.is_active)!;

  const run = spawnSync("python3", [join(import.meta.dir, "opportunity-detail-metadata.py")], {
    stdio: "inherit",
    env: {
      ...process.env,
      APP_URL,
      TEST_VISIBLE_ID: visible.id,
      TEST_VISIBLE_TITLE: visibleTitle,
      TEST_HIDDEN_ID: hidden.id,
      TEST_HIDDEN_TITLE: hiddenTitle,
      TEST_PROVIDER_ORG: providerOrg,
      TEST_DESCRIPTION: description,
      TEST_STUDENT_EMAIL: studentEmail,
      TEST_PASSWORD: password,
    },
  });
  if (run.status !== 0) failed = true;

  await owner.auth.signOut();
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
