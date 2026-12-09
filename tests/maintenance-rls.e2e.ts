/**
 * End-to-end RLS test for maintenance requests.
 *
 * Signs in as a real, freshly-created student account and drives the actual
 * Data API (PostgREST) — the same layer the student portal uses — to verify
 * the student can only SELECT and INSERT maintenance requests for the
 * accommodation/room they are allocated to.
 *
 * Run with:  bun run test:maintenance-rls
 *
 * All fixtures (auth user, student, allocation, seeded requests) are created
 * with the service role and removed again at the end.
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
const email = `rls-test-${stamp}@grow-link-test.local`;
const password = `Test-${crypto.randomUUID()}`;

const cleanup: Array<() => Promise<unknown>> = [];

async function main() {
  // ---------- fixtures ----------
  const { data: created, error: userErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "RLS Test Student", role_requested: "student" },
  });
  if (userErr) throw userErr;
  const authUserId = created.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(authUserId));

  const { data: student, error: sErr } = await admin
    .from("students")
    .insert({ first_name: "RLS", last_name: `Test ${stamp}`, email, user_id: authUserId })
    .select("id")
    .single();
  if (sErr) throw sErr;
  const studentId = student.id as string;
  cleanup.push(() => admin.from("students").delete().eq("id", studentId));

  const makeAccommodation = async (label: string) => {
    const { data, error } = await admin
      .from("accommodations")
      .insert({ name: `RLS ${label} ${stamp}` })
      .select("id")
      .single();
    if (error) throw error;
    cleanup.push(() => admin.from("accommodations").delete().eq("id", data.id));
    return data.id as string;
  };
  const makeRoom = async (accommodationId: string, label: string) => {
    const { data, error } = await admin
      .from("rooms")
      .insert({
        accommodation_id: accommodationId,
        room_number: `RLS-${label}-${stamp}`,
        room_type: "single",
        capacity: 1,
      })
      .select("id")
      .single();
    if (error) throw error;
    cleanup.push(() => admin.from("rooms").delete().eq("id", data.id));
    return { id: data.id as string, accommodation_id: accommodationId };
  };

  const ownAccommodationId = await makeAccommodation("own");
  const otherAccommodationId = await makeAccommodation("other");
  const ownRoom = await makeRoom(ownAccommodationId, "own");
  const otherRoomSameBuilding = await makeRoom(ownAccommodationId, "same-building");
  const otherBuildingRoom = await makeRoom(otherAccommodationId, "other-building");

  const today = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const { data: alloc, error: aErr } = await admin
    .from("allocations")
    .insert({
      student_id: studentId,
      room_id: ownRoom.id,
      lease_start: iso(today),
      lease_end: iso(new Date(today.getTime() + 180 * 864e5)),
      monthly_rate: 1000,
      status: "active",
    })
    .select("id")
    .single();
  if (aErr) throw aErr;
  cleanup.push(() => admin.from("allocations").delete().eq("id", alloc.id));

  // Seed one visible + one invisible maintenance request (service role bypasses RLS).
  const seed = async (
    accommodation_id: string,
    room_id: string,
    title: string,
    requestStudentId?: string,
  ) => {
    const { data, error } = await admin
      .from("maintenance_requests")
      .insert({
        accommodation_id,
        room_id,
        student_id: requestStudentId ?? null,
        title,
        status: "open",
        category: "plumbing",
        area_type: "room",
        priority: "medium",
        reporter_role: requestStudentId ? "student" : "staff",
        reporter_name: "RLS fixture",
        reporter_contact: `fixture-${stamp}@grow-link-test.local`,
      })
      .select("id")
      .single();
    if (error) throw error;
    cleanup.push(() => admin.from("maintenance_requests").delete().eq("id", data.id));
    return data.id as string;
  };
  const visibleId = await seed(
    ownRoom.accommodation_id,
    ownRoom.id,
    `RLS visible ${stamp}`,
    studentId,
  );
  const hiddenSameBuildingId = await seed(
    otherRoomSameBuilding.accommodation_id,
    otherRoomSameBuilding.id,
    `RLS hidden same-building ${stamp}`,
  );
  const hiddenOtherBuildingId = await seed(
    otherBuildingRoom.accommodation_id,
    otherBuildingRoom.id,
    `RLS hidden other-building ${stamp}`,
  );

  // ---------- sign in as the student (real API layer) ----------
  const asStudent: SupabaseClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: session, error: signInErr } = await asStudent.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr) throw signInErr;
  check("student can sign in", !!session.session, email);

  const { data: sid } = await asStudent.rpc("current_student_id");
  check("current_student_id resolves to the student row", sid === studentId, String(sid));

  // ---------- SELECT scoping ----------
  const { data: visibleRows, error: selErr } = await asStudent
    .from("maintenance_requests")
    .select("id, accommodation_id, room_id")
    .in("id", [visibleId, hiddenSameBuildingId, hiddenOtherBuildingId]);
  check("select does not error for student", !selErr, selErr?.message ?? "");
  const ids = (visibleRows ?? []).map((r) => r.id);
  check("own room request is visible", ids.includes(visibleId));
  check("other room in same building is hidden", !ids.includes(hiddenSameBuildingId));
  check("other building request is hidden", !ids.includes(hiddenOtherBuildingId));

  const { data: allRows } = await asStudent
    .from("maintenance_requests")
    .select("room_id, accommodation_id");
  const leaked = (allRows ?? []).filter(
    (r) => r.room_id !== ownRoom.id && r.accommodation_id !== ownRoom.accommodation_id,
  );
  check(
    "unfiltered list leaks nothing outside the allocation",
    leaked.length === 0,
    `${allRows?.length ?? 0} rows visible`,
  );

  // ---------- INSERT scoping ----------
  const insert = async (payload: Record<string, unknown>) => {
    const { data, error } = await asStudent
      .from("maintenance_requests")
      .insert({
        title: `RLS insert ${stamp}`,
        status: "open",
        category: "plumbing",
        area_type: "room",
        priority: "medium",
        reporter_name: "RLS Test Student",
        reporter_contact: email,
        ...payload,
      })
      .select("id")
      .maybeSingle();
    if (data?.id) cleanup.push(() => admin.from("maintenance_requests").delete().eq("id", data.id));
    return { ok: !error, error };
  };

  const own = await insert({
    accommodation_id: ownRoom.accommodation_id,
    room_id: ownRoom.id,
    student_id: studentId,
    reporter_role: "student",
  });
  check("insert for own room is allowed", own.ok, own.error?.message ?? "");

  const commonArea = await insert({
    accommodation_id: ownRoom.accommodation_id,
    room_id: null,
    student_id: studentId,
    reporter_role: "student",
    area_type: "common_area",
    common_area: "Kitchen",
  });
  check(
    "insert for own building common area is allowed",
    commonArea.ok,
    commonArea.error?.message ?? "",
  );

  const otherRoom = await insert({
    accommodation_id: otherRoomSameBuilding.accommodation_id,
    room_id: otherRoomSameBuilding.id,
    student_id: studentId,
    reporter_role: "student",
  });
  check(
    "insert for another room is rejected",
    !otherRoom.ok,
    otherRoom.error?.message ?? "unexpectedly inserted",
  );

  const otherBuilding = await insert({
    accommodation_id: otherBuildingRoom.accommodation_id,
    room_id: otherBuildingRoom.id,
    student_id: studentId,
    reporter_role: "student",
  });
  check(
    "insert for another building is rejected",
    !otherBuilding.ok,
    otherBuilding.error?.message ?? "unexpectedly inserted",
  );

  const { data: someoneElse } = await admin
    .from("students")
    .select("id")
    .neq("id", studentId)
    .limit(1)
    .maybeSingle();
  if (someoneElse) {
    const spoof = await insert({
      accommodation_id: ownRoom.accommodation_id,
      room_id: ownRoom.id,
      student_id: someoneElse.id,
      reporter_role: "student",
    });
    check(
      "insert on behalf of another student is rejected",
      !spoof.ok,
      spoof.error?.message ?? "unexpectedly inserted",
    );
  }

  const asStaff = await insert({
    accommodation_id: ownRoom.accommodation_id,
    room_id: ownRoom.id,
    student_id: null,
    reporter_role: "staff",
  });
  check(
    "student claiming reporter_role=staff is rejected",
    !asStaff.ok,
    asStaff.error?.message ?? "unexpectedly inserted",
  );

  const nullStudent = await insert({
    accommodation_id: ownRoom.accommodation_id,
    room_id: ownRoom.id,
    student_id: null,
    reporter_role: "student",
  });
  check(
    "student insert without student_id is rejected",
    !nullStudent.ok,
    nullStudent.error?.message ?? "unexpectedly inserted",
  );

  await asStudent.auth.signOut();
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
