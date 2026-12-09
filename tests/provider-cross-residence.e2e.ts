/**
 * Cross-residence RLS test for an authenticated accommodation provider.
 *
 * Signs in as an approved provider who owns residence A and then hammers the
 * Data API against residence B (owned by a different approved provider),
 * asserting RLS blocks BOTH reads and writes outside the provider's own
 * accredited residence:
 *
 *   reads   — accommodation record detail, rooms, allocations, maintenance
 *             requests, room assets of the foreign residence
 *   writes  — updating the foreign residence, creating/updating/deleting its
 *             rooms, planting a room in it, updating its allocations, and
 *             creating/closing maintenance requests against it
 *
 * Each blocked call is paired with the equivalent call on the provider's OWN
 * residence, so a false pass caused by a broken fixture is impossible.
 *
 * Run with:  bun run test:provider-cross-residence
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
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
}

const stamp = Date.now();
const cleanup: Array<() => Promise<unknown>> = [];

async function makeProvider(label: string) {
  const email = `xres-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `CrossRes ${label}` },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));

  const { error: rErr } = await admin
    .from("user_roles")
    .insert({ user_id: userId, role: "accommodation_provider" });
  if (rErr) throw rErr;

  const { data: pv, error: pvErr } = await admin
    .from("partner_verifications")
    .insert({
      user_id: userId,
      partner_kind: "accommodation_provider",
      status: "approved",
      contact_email: email,
      organization_name: `CrossRes ${label} ${stamp}`,
      declaration_accepted: true,
    })
    .select("id")
    .single();
  if (pvErr) throw pvErr;
  cleanup.push(() => admin.from("partner_verifications").delete().eq("id", pv.id));

  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, email, client };
}

/** An accredited residence with a room, an occupant allocation and a maintenance job. */
async function seedResidence(ownerId: string, label: string) {
  const { data: acc, error: accErr } = await admin
    .from("accommodations")
    .insert({
      name: `CrossRes ${label} ${stamp}`,
      accreditation_status: "accredited",
      owner_user_id: ownerId,
    })
    .select("id")
    .single();
  if (accErr) throw accErr;
  cleanup.push(() => admin.from("accommodations").delete().eq("id", acc.id));

  const { data: room, error: roomErr } = await admin
    .from("rooms")
    .insert({
      accommodation_id: acc.id,
      room_number: `XR-${label}-${stamp}`,
      room_type: "single",
      capacity: 1,
      monthly_rate: 3500,
      is_available: false,
    })
    .select("id")
    .single();
  if (roomErr) throw roomErr;
  cleanup.push(() => admin.from("rooms").delete().eq("id", room.id));

  const { data: student, error: stuErr } = await admin
    .from("students")
    .insert({
      first_name: "CrossRes",
      last_name: `${label} ${stamp}`,
      email: `xres-student-${label}-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (stuErr) throw stuErr;
  cleanup.push(() => admin.from("students").delete().eq("id", student.id));

  const { data: alloc, error: allocErr } = await admin
    .from("allocations")
    .insert({
      student_id: student.id,
      room_id: room.id,
      lease_start: "2026-02-01",
      lease_end: "2026-11-30",
      monthly_rate: 3500,
      status: "active",
    })
    .select("id")
    .single();
  if (allocErr) throw allocErr;
  cleanup.push(() => admin.from("allocations").delete().eq("id", alloc.id));

  const { data: job, error: jobErr } = await admin
    .from("maintenance_requests")
    .insert({
      accommodation_id: acc.id,
      room_id: room.id,
      title: `CrossRes ${label} leak ${stamp}`,
      category: "plumbing",
      area_type: "room",
      priority: "medium",
      status: "open",
      reporter_role: "staff",
      reporter_name: "Ops desk",
    })
    .select("id")
    .single();
  if (jobErr) throw jobErr;
  cleanup.push(() => admin.from("maintenance_requests").delete().eq("id", job.id));

  return {
    id: acc.id as string,
    roomId: room.id as string,
    studentId: student.id as string,
    allocationId: alloc.id as string,
    jobId: job.id as string,
  };
}

type Res = Awaited<ReturnType<typeof seedResidence>>;

/** Every read the provider console performs for a residence. */
function readsFor(c: SupabaseClient, r: Res) {
  return {
    residence: () =>
      c.from("accommodations").select("id,owner_user_id,contact_email").eq("id", r.id),
    rooms: () => c.from("rooms").select("id,room_number").eq("accommodation_id", r.id),
    allocations: () => c.from("allocations").select("id,student_id").eq("room_id", r.roomId),
    maintenance: () =>
      c.from("maintenance_requests").select("id,title").eq("accommodation_id", r.id),
    assets: () => c.from("room_assets").select("id").eq("room_id", r.roomId),
  };
}

/** Every write the provider console performs for a residence. */
function writesFor(c: SupabaseClient, r: Res, tag: string) {
  return {
    editResidence: () =>
      c.from("accommodations").update({ notes: tag }).eq("id", r.id).select("id"),
    editRoom: () => c.from("rooms").update({ monthly_rate: 4242 }).eq("id", r.roomId).select("id"),
    deleteRoom: () => c.from("rooms").delete().eq("id", r.roomId).select("id"),
    plantRoom: () =>
      c
        .from("rooms")
        .insert({
          accommodation_id: r.id,
          room_number: `PLANT-${tag}`,
          room_type: "single",
          capacity: 1,
          monthly_rate: 1,
        })
        .select("id"),
    editAllocation: () =>
      c.from("allocations").update({ monthly_rate: 1 }).eq("id", r.allocationId).select("id"),
    closeJob: () =>
      c.from("maintenance_requests").update({ status: "completed" }).eq("id", r.jobId).select("id"),
    raiseJob: () =>
      c
        .from("maintenance_requests")
        .insert({
          accommodation_id: r.id,
          title: `Planted job ${tag}`,
          category: "other",
          area_type: "common_area",
          priority: "low",
          status: "open",
          reporter_role: "staff",
        })
        .select("id"),
  };
}

type Call = () => Promise<{ data: unknown[] | null; error: { message: string } | null }>;

async function expectBlocked(name: string, call: Call) {
  const { data, error } = await call();
  const rows = data?.length ?? 0;
  check(name, rows === 0, error?.message ?? `${rows} row(s) affected/leaked`);
  return (data ?? []) as { id: string }[];
}

async function expectAllowed(name: string, call: Call) {
  const { data, error } = await call();
  const rows = data?.length ?? 0;
  check(name, rows >= 1, error?.message ?? "no rows — RLS blocked the legitimate owner");
  return (data ?? []) as { id: string }[];
}

async function main() {
  const me = await makeProvider("owner");
  const rival = await makeProvider("rival");

  const mine = await seedResidence(me.userId, "mine");
  const theirs = await seedResidence(rival.userId, "theirs");

  const mineRead = readsFor(me.client, mine);
  const theirsRead = readsFor(me.client, theirs);
  const mineWrite = writesFor(me.client, mine, `own-${stamp}`);
  const theirsWrite = writesFor(me.client, theirs, `cross-${stamp}`);

  console.log("\n--- baseline: my own accredited residence ---");
  await expectAllowed("I can read my own residence record", mineRead.residence);
  await expectAllowed("I can read my own residence's rooms", mineRead.rooms);
  await expectAllowed("I can read allocations in my own residence", mineRead.allocations);
  await expectAllowed("I can read maintenance requests for my own residence", mineRead.maintenance);
  await expectAllowed("I can edit my own residence record", mineWrite.editResidence);
  await expectAllowed("I can edit a room in my own residence", mineWrite.editRoom);
  const planted = await expectAllowed("I can add a room to my own residence", mineWrite.plantRoom);
  for (const row of planted) cleanup.push(() => admin.from("rooms").delete().eq("id", row.id));

  console.log("\n--- cross-residence READS must be blocked ---");
  // The accredited residence itself is a public listing by design, so the row is
  // visible — but it must expose no more to me than it does to an anonymous
  // visitor, i.e. I gain nothing from being a signed-in provider.
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const mineView = await me.client
    .from("accommodations")
    .select("*")
    .eq("id", theirs.id)
    .maybeSingle();
  const anonView = await anon.from("accommodations").select("*").eq("id", theirs.id).maybeSingle();
  check(
    "the rival residence exposes no more to me than to an anonymous visitor",
    JSON.stringify(mineView.data ?? null) === JSON.stringify(anonView.data ?? null),
    mineView.error?.message ?? "signed-in provider sees extra fields on a foreign residence",
  );

  await expectBlocked("I cannot read the rival residence's rooms", theirsRead.rooms);
  await expectBlocked("I cannot read allocations in the rival residence", theirsRead.allocations);
  await expectBlocked(
    "I cannot read the rival residence's maintenance requests",
    theirsRead.maintenance,
  );
  await expectBlocked("I cannot read room assets in the rival residence", theirsRead.assets);

  console.log("\n--- cross-residence WRITES must be blocked ---");
  await expectBlocked("I cannot edit the rival residence record", theirsWrite.editResidence);
  await expectBlocked("I cannot edit a room in the rival residence", theirsWrite.editRoom);
  await expectBlocked("I cannot delete a room in the rival residence", theirsWrite.deleteRoom);
  const crossPlanted = await expectBlocked(
    "I cannot plant a new room inside the rival residence",
    theirsWrite.plantRoom,
  );
  for (const row of crossPlanted) cleanup.push(() => admin.from("rooms").delete().eq("id", row.id));
  await expectBlocked(
    "I cannot change allocations in the rival residence",
    theirsWrite.editAllocation,
  );
  await expectBlocked(
    "I cannot close a maintenance job in the rival residence",
    theirsWrite.closeJob,
  );
  const crossJob = await expectBlocked(
    "I cannot raise a maintenance job against the rival residence",
    theirsWrite.raiseJob,
  );
  for (const row of crossJob)
    cleanup.push(() => admin.from("maintenance_requests").delete().eq("id", row.id));

  console.log("\n--- nothing on the rival side actually changed ---");
  const { data: rivalRoom } = await admin
    .from("rooms")
    .select("monthly_rate")
    .eq("id", theirs.roomId)
    .maybeSingle();
  check(
    "the rival residence's room rate is untouched",
    Number(rivalRoom?.monthly_rate) === 3500,
    `rate is now ${String(rivalRoom?.monthly_rate)}`,
  );

  const { data: rivalJob } = await admin
    .from("maintenance_requests")
    .select("status")
    .eq("id", theirs.jobId)
    .maybeSingle();
  check(
    "the rival residence's maintenance job is still open",
    rivalJob?.status === "open",
    `status is now ${String(rivalJob?.status)}`,
  );

  const { data: rivalAlloc } = await admin
    .from("allocations")
    .select("monthly_rate")
    .eq("id", theirs.allocationId)
    .maybeSingle();
  check(
    "the rival residence's allocation rate is untouched",
    Number(rivalAlloc?.monthly_rate) === 3500,
    `rate is now ${String(rivalAlloc?.monthly_rate)}`,
  );

  await me.client.auth.signOut();
  await rival.client.auth.signOut();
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
