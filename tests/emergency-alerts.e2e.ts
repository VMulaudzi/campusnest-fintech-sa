/**
 * Emergency button access test.
 *
 * Proves that only a placed student can raise an alert, that a repeat press
 * within 2 minutes reuses the same alert, that only the sender, the
 * residence's own team and Grow-Link staff can see it, that only the
 * residence team can respond (with a note to close), and that the residence
 * team — not another landlord — is notified.
 *
 * Run with:  bun run test:emergency-alerts
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  process.env.VITE_SUPABASE_ANON_KEY!;
if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) throw new Error("Missing backend env vars");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const results: { name: string; pass: boolean; detail: string }[] = [];
function check(name: string, pass: boolean, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`);
}
const stamp = Date.now();
const cleanup: Array<() => Promise<unknown>> = [];

async function makeUser(label: string, role?: string) {
  const email = `sos-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `SOS ${label}` },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("notifications").delete().eq("user_id", userId));
  if (role) {
    const { error: rErr } = await admin.from("user_roles").insert({ user_id: userId, role });
    if (rErr) throw rErr;
    cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));
  }
  const client = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, email, client };
}

async function makeResidence(ownerId: string, label: string) {
  const { data: acc, error } = await admin
    .from("accommodations")
    .insert({
      name: `SOS ${label} ${stamp}`,
      accreditation_status: "accredited",
      owner_user_id: ownerId,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("accommodations").delete().eq("id", acc.id));
  const { data: room, error: rErr } = await admin
    .from("rooms")
    .insert({
      accommodation_id: acc.id,
      room_number: `SOS-${label}-${stamp}`,
      room_type: "sharing_double",
      capacity: 2,
      monthly_rate: 3500,
      is_available: false,
    })
    .select("id")
    .single();
  if (rErr) throw rErr;
  cleanup.push(() => admin.from("rooms").delete().eq("id", room.id));
  return { id: acc.id as string, roomId: room.id as string };
}

async function makeStudent(label: string, roomId?: string, bed?: string) {
  const u = await makeUser(label);
  const { data: st, error } = await admin
    .from("students")
    .insert({
      first_name: "SOS",
      last_name: `${label} ${stamp}`,
      email: u.email,
      user_id: u.userId,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("students").delete().eq("id", st.id));
  if (roomId) {
    const { data: al, error: aErr } = await admin
      .from("allocations")
      .insert({
        student_id: st.id,
        room_id: roomId,
        lease_start: "2026-02-01",
        lease_end: "2026-11-30",
        monthly_rate: 3500,
        status: "active",
        bed_label: bed ?? "A",
      })
      .select("id")
      .single();
    if (aErr) throw aErr;
    cleanup.push(() => admin.from("allocations").delete().eq("id", al.id));
  }
  return { ...u, studentId: st.id as string };
}

async function visible(c: SupabaseClient, id: string) {
  const { data } = await c.from("security_alerts").select("id").eq("id", id);
  return (data ?? []).length === 1;
}

async function main() {
  const ownerA = await makeUser("owner-a", "accommodation_provider");
  const ownerB = await makeUser("owner-b", "accommodation_provider");
  const resA = await makeResidence(ownerA.userId, "A");
  await makeResidence(ownerB.userId, "B");
  const sender = await makeStudent("sender", resA.roomId);
  const roommate = await makeStudent("roommate", resA.roomId, "B");
  const unplaced = await makeStudent("unplaced");
  cleanup.push(() => admin.from("security_alerts").delete().eq("accommodation_id", resA.id));
  // Alerts also notify every Grow-Link super admin/manager: remove those test notifications.
  const alertIds: string[] = [];
  cleanup.push(() =>
    alertIds.length
      ? admin
          .from("notifications")
          .delete()
          .like("event_type", "security_alert%")
          .filter("metadata->>alert_id", "in", `(${alertIds.join(",")})`)
      : Promise.resolve(),
  );

  const { error: unplacedErr } = await unplaced.client.rpc("raise_security_alert", {
    _alert_type: "security",
  });
  check("a student with no residence cannot raise an alert", !!unplacedErr);

  const { data: alertId, error: raiseErr } = await sender.client.rpc("raise_security_alert", {
    _alert_type: "security",
    _message: "Someone at my window",
    _latitude: -22.97,
    _longitude: 30.44,
  });
  check("a placed student can raise an alert", !raiseErr && !!alertId, raiseErr?.message);
  const id = alertId as string;
  if (id) alertIds.push(id);

  const { data: again } = await sender.client.rpc("raise_security_alert", {
    _alert_type: "security",
    _message: "Still here",
  });
  check(
    "a second press within 2 minutes reuses the same alert",
    again === id,
    `got ${String(again)}`,
  );

  const { data: row } = await admin
    .from("security_alerts")
    .select("room_id, accommodation_id, status")
    .eq("id", id)
    .single();
  check(
    "the alert carries the student's own residence and room",
    row?.accommodation_id === resA.id && row?.room_id === resA.roomId,
  );

  check("the sender sees their alert", await visible(sender.client, id));
  check("a roommate cannot see another student's alert", !(await visible(roommate.client, id)));
  check("the residence owner sees the alert", await visible(ownerA.client, id));
  check("another landlord cannot see the alert", !(await visible(ownerB.client, id)));

  const { data: notesA } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", ownerA.userId)
    .eq("event_type", "security_alert_raised");
  const { data: notesB } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", ownerB.userId)
    .eq("event_type", "security_alert_raised");
  check(
    "the residence owner is notified once",
    (notesA ?? []).length === 1,
    `got ${(notesA ?? []).length}`,
  );
  check("another landlord is not notified", (notesB ?? []).length === 0);

  const { error: insErr } = await sender.client
    .from("security_alerts")
    .insert({ accommodation_id: resA.id, user_id: sender.userId });
  check("students cannot write alerts directly", !!insErr);
  const { error: selfAck } = await sender.client.rpc("respond_security_alert", {
    _alert_id: id,
    _status: "acknowledged",
  });
  check("a student cannot acknowledge an alert", !!selfAck);
  const { error: rivalAck } = await ownerB.client.rpc("respond_security_alert", {
    _alert_id: id,
    _status: "acknowledged",
  });
  check("another landlord cannot respond", !!rivalAck);

  const { error: ackErr } = await ownerA.client.rpc("respond_security_alert", {
    _alert_id: id,
    _status: "acknowledged",
  });
  check("the residence owner can acknowledge", !ackErr, ackErr?.message);
  const { data: senderNote } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", sender.userId)
    .eq("event_type", "security_alert_acknowledged");
  check("the student is told help is on the way", (senderNote ?? []).length === 1);

  const { error: noNote } = await ownerA.client.rpc("respond_security_alert", {
    _alert_id: id,
    _status: "resolved",
    _note: "  ",
  });
  check("closing an alert needs a note", !!noNote);
  const { error: resolveErr } = await ownerA.client.rpc("respond_security_alert", {
    _alert_id: id,
    _status: "resolved",
    _note: "Guard attended",
  });
  check("the residence owner can resolve with a note", !resolveErr, resolveErr?.message);

  const { error: reopen } = await ownerA.client.rpc("respond_security_alert", {
    _alert_id: id,
    _status: "acknowledged",
  });
  check("a closed alert cannot be reopened", !!reopen);

  const { data: fresh, error: freshErr } = await sender.client.rpc("raise_security_alert", {
    _alert_type: "medical",
  });
  check(
    "after closing, a new press sends a new alert",
    !freshErr && !!fresh && fresh !== id,
    freshErr?.message,
  );
  if (fresh) alertIds.push(fresh as string);
  const { error: cancelErr } = await sender.client.rpc("cancel_security_alert", {
    _alert_id: fresh as string,
  });
  const { data: cancelled } = await admin
    .from("security_alerts")
    .select("status")
    .eq("id", fresh as string)
    .single();
  check(
    "the student can cancel their own alert",
    !cancelErr && cancelled?.status === "cancelled",
    cancelErr?.message,
  );
  const { error: rmCancel } = await roommate.client.rpc("cancel_security_alert", { _alert_id: id });
  check("a roommate cannot cancel someone else's alert", !!rmCancel);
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
