/**
 * Security regression test — authenticated access to residence photos.
 *
 * Guards the fix for "accommodation_photos_public_regardless_of_status":
 * photos of a residence are reachable by signed-in users only while that
 * residence has a current approved accreditation. Everything else (draft /
 * pending / rejected) is restricted to the owning provider and housing staff.
 *
 * Fixtures (service role, torn down at the end):
 *   - residence A  — accredited, owned by provider A, 1 photo object
 *   - residence B  — draft (not accredited), owned by provider B, 1 photo object
 *
 * Asserted:
 *   bucket      — accommodation-photos is private (no public URL reads)
 *   anon        — cannot read either residence row or photo object
 *   student     — may read A's accredited photo; blocked on B's photo object
 *   provider B  — may read its OWN draft residence photo (owner path works)
 *   provider A  — may NOT read provider B's draft residence photo
 *   student     — unrelated authenticated user cannot read B's photo
 *   downgrade   — flipping A to 'draft' immediately hides its photo from anon
 *
 * Run with:  bun run test:residence-photos-rls
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_ANON_KEY!;

if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
  throw new Error("Missing backend env vars (URL / service role / publishable key)");
}

const BUCKET = "accommodation-photos";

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
const cleanup: Array<() => Promise<unknown>> = [];

function anonClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function makeUser(label: string, role: string) {
  const email = `photos-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Photos ${label}` },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));

  await admin.from("user_roles").delete().eq("user_id", userId);
  const { error: rErr } = await admin.from("user_roles").insert({ user_id: userId, role });
  if (rErr) throw rErr;

  const client = anonClient();
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw new Error(`sign-in failed for ${label}: ${sErr.message}`);
  return { userId, email, client };
}

async function makeResidence(opts: {
  label: string;
  ownerUserId: string;
  status: "accredited" | "draft";
}) {
  const { data, error } = await admin
    .from("accommodations")
    .insert({
      name: `Photo Test ${opts.label} ${stamp}`,
      address: "1 Test Street",
      accreditation_status: opts.status,
      owner_user_id: opts.ownerUserId,
      total_rooms: 1,
    })
    .select("id")
    .single();
  if (error) throw error;
  const id = data.id as string;
  cleanup.push(() => admin.from("accommodations").delete().eq("id", id));

  if (opts.status === "accredited") {
    const { data: application, error: appError } = await admin
      .from("accreditation_applications")
      .insert({ accommodation_id: id, status: "accredited", pass_status: "accredit" } as never)
      .select("id")
      .single();
    if (appError) throw appError;
    cleanup.push(() => admin.from("accreditation_applications").delete().eq("id", application.id));
  }

  const path = `${id}/photo-${stamp}.txt`;
  const { error: upErr } = await admin.storage
    .from(BUCKET)
    .upload(path, new Blob(["fixture"], { type: "text/plain" }), { upsert: true });
  if (upErr) throw upErr;
  cleanup.push(() => admin.storage.from(BUCKET).remove([path]));

  await admin
    .from("accommodations")
    .update({ photos: [path] })
    .eq("id", id);
  return { id, path };
}

/** True when the caller can actually read the object bytes. */
async function canDownload(client: SupabaseClient, path: string) {
  const { data, error } = await client.storage.from(BUCKET).download(path);
  if (error || !data) return false;
  return (await data.text()).length > 0;
}

async function canSign(client: SupabaseClient, path: string) {
  const { data, error } = await client.storage.from(BUCKET).createSignedUrl(path, 60);
  return !error && !!data?.signedUrl;
}

async function main() {
  const providerA = await makeUser("owner-a", "accommodation_provider");
  const providerB = await makeUser("owner-b", "accommodation_provider");
  const student = await makeUser("student", "student");

  const accredited = await makeResidence({
    label: "accredited",
    ownerUserId: providerA.userId,
    status: "accredited",
  });
  const draft = await makeResidence({
    label: "draft",
    ownerUserId: providerB.userId,
    status: "draft",
  });

  // ---- bucket must stay private -------------------------------------------
  const { data: buckets } = await admin.storage.listBuckets();
  const bucket = buckets?.find((b) => b.name === BUCKET);
  check(
    "accommodation-photos bucket is private",
    bucket?.public === false,
    `public=${bucket?.public}`,
  );

  const publicUrl = admin.storage.from(BUCKET).getPublicUrl(accredited.path).data.publicUrl;
  const publicRes = await fetch(publicUrl);
  check(
    "public (unsigned) URL cannot read an accredited photo",
    !publicRes.ok,
    `status ${publicRes.status}`,
  );

  // ---- anonymous visitors --------------------------------------------------
  const anon = anonClient();

  const { data: anonAccRow } = await anon
    .from("accommodations_public")
    .select("id, photos")
    .eq("id", accredited.id)
    .maybeSingle();
  check("anon cannot read the accredited residence row", !anonAccRow, "row visible");

  const { data: anonDraftRow } = await anon
    .from("accommodations_public")
    .select("id, photos")
    .eq("id", draft.id)
    .maybeSingle();
  check("anon cannot read the non-accredited residence row", !anonDraftRow);

  check(
    "anon cannot download an accredited residence photo",
    !(await canDownload(anon, accredited.path)),
  );
  check("anon cannot sign an accredited residence photo", !(await canSign(anon, accredited.path)));

  check(
    "anon cannot download a non-accredited residence photo",
    !(await canDownload(anon, draft.path)),
  );
  check("anon cannot sign a non-accredited residence photo", !(await canSign(anon, draft.path)));

  const { data: anonList } = await anon.storage.from(BUCKET).list(draft.id);
  check("anon cannot list a non-accredited residence photo folder", (anonList?.length ?? 0) === 0);

  // ---- owner + cross-owner -------------------------------------------------
  check(
    "owning provider reads its own non-accredited residence photo",
    await canDownload(providerB.client, draft.path),
  );
  check(
    "other provider cannot read a foreign non-accredited residence photo",
    !(await canDownload(providerA.client, draft.path)),
  );
  check(
    "unrelated student cannot read a non-accredited residence photo",
    !(await canDownload(student.client, draft.path)),
  );
  check(
    "signed-in student can still read an accredited residence photo",
    await canDownload(student.client, accredited.path),
  );

  // ---- accreditation downgrade must revoke signed-in photo access ----------
  await admin
    .from("accommodations")
    .update({ accreditation_status: "draft" })
    .eq("id", accredited.id);
  check(
    "photo access is revoked as soon as accreditation is withdrawn",
    !(await canDownload(student.client, accredited.path)),
  );
  await admin
    .from("accommodations")
    .update({ accreditation_status: "accredited" })
    .eq("id", accredited.id);
  check(
    "photo access returns when accreditation is restored",
    await canDownload(student.client, accredited.path),
  );
}

main()
  .catch((err) => {
    check(
      "suite ran without unexpected errors",
      false,
      err instanceof Error ? err.message : String(err),
    );
  })
  .finally(async () => {
    for (const fn of cleanup.reverse()) {
      try {
        await fn();
      } catch {
        /* best effort */
      }
    }
    const failed = results.filter((r) => !r.pass);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    if (failed.length) {
      console.log(`Failed: ${failed.map((f) => f.name).join(", ")}`);
      process.exit(1);
    }
  });
