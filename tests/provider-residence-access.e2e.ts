/**
 * End-to-end sign-in / access test for accommodation-provider pages.
 *
 * Proves that only an authenticated provider user who OWNS an accredited
 * residence can reach that residence's provider data:
 *   - anonymous visitors cannot browse the residence table or access
 *     provider-side data (rooms) or edit the residence
 *   - the signed-in owner can read + edit their own residence and its rooms
 *   - another accommodation provider cannot read/edit the residence's rooms
 *     nor update the residence record
 *   - a student cannot touch provider data at all
 *   - the /admin provider console gate (partner_is_verified) only passes for
 *     an approved partner, so an unverified provider is bounced to /verification
 *
 * Run with:  bun run test:provider-residence-access
 *
 * All fixtures are created with the service role and removed at the end.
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

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type Result = { name: string; pass: boolean; detail: string };
const results: Result[] = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const stamp = Date.now();
const cleanup: Array<() => Promise<unknown>> = [];

async function makeUser(label: string, role: string | null) {
  const email = `provaccess-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `ProvAccess ${label}` },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  if (role) {
    const { error: rErr } = await admin.from("user_roles").insert({ user_id: userId, role });
    if (rErr) throw rErr;
  }
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, email, password, client };
}

/** Approved partner verification — what the /admin route gate requires. */
async function approvePartner(userId: string) {
  const { data, error } = await admin
    .from("partner_verifications")
    .insert({
      user_id: userId,
      partner_kind: "accommodation_provider",
      status: "approved",
      contact_email: `partner-${userId}@grow-link-test.local`,
      organization_name: `ProvAccess Partner ${stamp}`,
      declaration_accepted: true,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("partner_verifications").delete().eq("id", data.id));
}

async function seedResidence(ownerId: string | null, label: string) {
  const { data, error } = await admin
    .from("accommodations")
    .insert({
      name: `ProvAccess ${label} ${stamp}`,
      accreditation_status: "accredited",
      owner_user_id: ownerId,
    })
    .select("id")
    .single();
  if (error) throw error;
  const id = data.id as string;
  cleanup.push(() => admin.from("accommodations").delete().eq("id", id));

  const { data: room, error: rErr } = await admin
    .from("rooms")
    .insert({ accommodation_id: id, room_number: `PA-${label}-${stamp}`, room_type: "single" })
    .select("id")
    .single();
  if (rErr) throw rErr;
  cleanup.push(() => admin.from("rooms").delete().eq("id", room.id));

  return { id, roomId: room.id as string };
}

async function canReadRooms(client: SupabaseClient, accommodationId: string) {
  const { data, error } = await client
    .from("rooms")
    .select("id")
    .eq("accommodation_id", accommodationId);
  return { rows: data?.length ?? 0, error };
}

async function canRenameResidence(client: SupabaseClient, id: string, name: string) {
  const { data, error } = await client
    .from("accommodations")
    .update({ notes: name })
    .eq("id", id)
    .select("id");
  return { changed: (data ?? []).length, error };
}

async function main() {
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const owner = await makeUser("owner", "accommodation_provider");
  const otherProvider = await makeUser("other-provider", "accommodation_provider");
  const unverified = await makeUser("unverified-provider", "accommodation_provider");
  const student = await makeUser("student", "student");

  await approvePartner(owner.userId);
  await approvePartner(otherProvider.userId);

  const residence = await seedResidence(owner.userId, "residence");
  const foreign = await seedResidence(otherProvider.userId, "foreign");

  // ---------- anonymous ----------
  const anonList = await anon.from("accommodations_public").select("id").eq("id", residence.id);
  check(
    "anonymous visitor cannot browse accredited residence listings",
    Boolean(anonList.error) || (anonList.data ?? []).length === 0,
    anonList.error?.message ?? "public listing unexpectedly readable",
  );

  const anonRooms = await canReadRooms(anon, residence.id);
  check(
    "anonymous visitor cannot open the residence's provider room data",
    anonRooms.rows === 0,
    anonRooms.error?.message ?? `${anonRooms.rows} rooms leaked`,
  );

  const anonEdit = await canRenameResidence(anon, residence.id, `anon-${stamp}`);
  check(
    "anonymous visitor cannot edit the residence",
    anonEdit.changed === 0,
    anonEdit.error?.message ?? "anonymous update applied",
  );

  // ---------- the owning provider ----------
  const ownerRead = await owner.client
    .from("accommodations")
    .select("id,owner_user_id")
    .eq("id", residence.id)
    .maybeSingle();
  check(
    "signed-in owner reads their own residence",
    ownerRead.data?.id === residence.id,
    ownerRead.error?.message ?? "owner could not read their residence",
  );

  const ownerRooms = await canReadRooms(owner.client, residence.id);
  check(
    "signed-in owner reads their residence's rooms",
    ownerRooms.rows === 1,
    ownerRooms.error?.message ?? `${ownerRooms.rows} rooms`,
  );

  const ownerEdit = await canRenameResidence(owner.client, residence.id, `owner-${stamp}`);
  check(
    "signed-in owner may edit their own residence",
    ownerEdit.changed === 1,
    ownerEdit.error?.message ?? "owner update rejected",
  );

  const ownerRoomWrite = await owner.client
    .from("rooms")
    .update({ monthly_rate: 1234 })
    .eq("id", residence.roomId)
    .select("id");
  check(
    "signed-in owner may manage rooms in their own residence",
    (ownerRoomWrite.data ?? []).length === 1,
    ownerRoomWrite.error?.message ?? "owner room update rejected",
  );

  // ---------- a different provider ----------
  const foreignRooms = await canReadRooms(otherProvider.client, residence.id);
  check(
    "another provider cannot read this residence's rooms",
    foreignRooms.rows === 0,
    foreignRooms.error?.message ?? `${foreignRooms.rows} rooms leaked cross-provider`,
  );

  const foreignEdit = await canRenameResidence(
    otherProvider.client,
    residence.id,
    `foreign-${stamp}`,
  );
  check(
    "another provider cannot edit this residence",
    foreignEdit.changed === 0,
    foreignEdit.error?.message ?? "cross-provider update applied",
  );

  const foreignRoomWrite = await otherProvider.client
    .from("rooms")
    .update({ monthly_rate: 999 })
    .eq("id", residence.roomId)
    .select("id");
  check(
    "another provider cannot change rooms in this residence",
    (foreignRoomWrite.data ?? []).length === 0,
    foreignRoomWrite.error?.message ?? "cross-provider room update applied",
  );

  const ownScope = await canReadRooms(otherProvider.client, foreign.id);
  check(
    "each provider still sees their OWN residence's rooms",
    ownScope.rows === 1,
    ownScope.error?.message ?? `${ownScope.rows} rooms`,
  );

  // ---------- a student ----------
  const studentRooms = await canReadRooms(student.client, residence.id);
  check(
    "an unrelated student cannot read the residence's rooms",
    studentRooms.rows === 0,
    studentRooms.error?.message ?? `${studentRooms.rows} rooms leaked to a student`,
  );

  const studentEdit = await canRenameResidence(student.client, residence.id, `student-${stamp}`);
  check(
    "an unrelated student cannot edit the residence",
    studentEdit.changed === 0,
    studentEdit.error?.message ?? "student update applied",
  );

  // ---------- the /admin provider console gate ----------
  const okGate = await owner.client.rpc("partner_is_verified", { _user_id: owner.userId });
  check(
    "approved provider passes the provider-console eligibility gate",
    okGate.data === true,
    okGate.error?.message ?? `gate returned ${String(okGate.data)}`,
  );

  const blockedGate = await unverified.client.rpc("partner_is_verified", {
    _user_id: unverified.userId,
  });
  check(
    "provider without an approved verification is blocked from the provider console",
    blockedGate.data === false,
    blockedGate.error?.message ?? `gate returned ${String(blockedGate.data)}`,
  );

  // ---------- signing out revokes access ----------
  await owner.client.auth.signOut();
  const afterSignOut = await canReadRooms(owner.client, residence.id);
  check(
    "after sign-out the former owner session can no longer read the rooms",
    afterSignOut.rows === 0,
    afterSignOut.error?.message ?? `${afterSignOut.rows} rooms still readable`,
  );

  for (const c of [otherProvider.client, unverified.client, student.client]) {
    await c.auth.signOut();
  }
}

main()
  .catch((e) => {
    console.error("Test harness error:", e instanceof Error ? e.message : e);
    results.push({ name: "harness", pass: false, detail: String(e) });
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
    process.exit(failed.length ? 1 : 0);
  });
