/**
 * U-Alert security company dispatch test.
 *
 * Proves that an emergency alert reaches only the residence's chosen security
 * company, that the company sees room and location but never the student's
 * identity, that only that company can accept / arrive / close (with ETA and
 * note), that the student and residence team see each step, and that a
 * residence without a company is recorded honestly as "not sent".
 *
 * Run with:  bun run test:security-company-alerts
 */
import { createClient } from "@supabase/supabase-js";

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
  const email = `sosco-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `SOSCO ${label}` },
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
      name: `SOSCO ${label} ${stamp}`,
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
      room_number: `SOSCO-${label}-${stamp}`,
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

async function main() {
  const owner = await makeUser("owner", "accommodation_provider");
  const res = await makeResidence(owner.userId, "A");
  const resNoCo = await makeResidence(owner.userId, "N");
  const student = await makeStudent("student", res.roomId);
  const other = await makeStudent("other", resNoCo.roomId);
  cleanup.push(() =>
    admin.from("security_alerts").delete().in("accommodation_id", [res.id, resNoCo.id]),
  );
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

  const { data: coA } = await admin
    .from("security_companies")
    .insert({ name: `Guard A ${stamp}`, control_room_phone: "0155550101" })
    .select("id")
    .single();
  const { data: coB } = await admin
    .from("security_companies")
    .insert({ name: `Guard B ${stamp}` })
    .select("id")
    .single();
  cleanup.push(() => admin.from("security_companies").delete().in("id", [coA!.id, coB!.id]));
  const guardA = await makeUser("guard-a");
  const guardB = await makeUser("guard-b");
  await admin.from("security_company_members").insert([
    { company_id: coA!.id, user_id: guardA.userId },
    { company_id: coB!.id, user_id: guardB.userId },
  ]);

  const { error: studentPick } = await student.client.rpc("set_residence_security_company", {
    _accommodation_id: res.id,
    _company_id: coA!.id,
  });
  check("a student cannot choose the residence's security company", !!studentPick);
  const { error: pickErr } = await owner.client.rpc("set_residence_security_company", {
    _accommodation_id: res.id,
    _company_id: coA!.id,
  });
  check("the residence owner can choose a security company", !pickErr, pickErr?.message);
  const { data: ownerSees } = await owner.client
    .from("security_companies")
    .select("id")
    .eq("id", coA!.id);
  check(
    "landlords can see active security companies to choose from",
    (ownerSees ?? []).length === 1,
  );
  const { error: forgeCo } = await owner.client
    .from("security_companies")
    .insert({ name: `Fake ${stamp}` });
  check("landlords cannot register security companies themselves", !!forgeCo);

  const { data: id, error: raiseErr } = await student.client.rpc("raise_security_alert", {
    _alert_type: "security",
    _message: "Intruder in Block B",
  });
  check("a placed student can raise an alert", !raiseErr && !!id, raiseErr?.message);
  if (id) alertIds.push(id as string);
  const { data: row } = await admin
    .from("security_alerts")
    .select("security_company_id, company_status, company_notified_count")
    .eq("id", id)
    .single();
  check(
    "the alert is sent to the residence's chosen company",
    row?.security_company_id === coA!.id &&
      row?.company_status === "notified" &&
      row?.company_notified_count === 1,
  );

  const { data: nA } = await admin
    .from("notifications")
    .select("id, body")
    .eq("user_id", guardA.userId)
    .eq("event_type", "security_alert_dispatch");
  const { data: nB } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", guardB.userId)
    .eq("event_type", "security_alert_dispatch");
  check("the chosen company's control room is notified", (nA ?? []).length === 1);
  check("another security company is not notified", (nB ?? []).length === 0);
  check(
    "the company notification never names the student",
    !(nA ?? []).some((n: { body?: string | null }) => String(n.body).includes(`student ${stamp}`)),
  );

  const { data: listA } = await guardA.client.rpc("security_company_alerts");
  const { data: listB } = await guardB.client.rpc("security_company_alerts");
  check(
    "the company sees the alert in its control room",
    (listA ?? []).some((a: { id: string }) => a.id === id),
  );
  check("another company cannot see it", !(listB ?? []).some((a: { id: string }) => a.id === id));
  check(
    "the control-room list carries no student identity",
    !(listA ?? []).some(
      (a: { student_id?: unknown; user_id?: unknown }) => "student_id" in a || "user_id" in a,
    ),
  );
  const { data: rawA } = await guardA.client.from("security_alerts").select("id").eq("id", id);
  check("the company cannot read the raw alert record", (rawA ?? []).length === 0);

  const { error: rivalAccept } = await guardB.client.rpc("security_company_respond", {
    _alert_id: id,
    _action: "accept",
    _responder_name: "Rival",
    _eta_minutes: 5,
  });
  check("another company cannot accept", !!rivalAccept);
  const { error: noEta } = await guardA.client.rpc("security_company_respond", {
    _alert_id: id,
    _action: "accept",
    _responder_name: "Officer Thabo",
  });
  check("accepting needs an arrival time", !!noEta);
  const { error: earlyClose } = await guardA.client.rpc("security_company_respond", {
    _alert_id: id,
    _action: "resolved",
    _note: "done",
  });
  check("the company cannot close before accepting", !!earlyClose);
  const { error: accErr } = await guardA.client.rpc("security_company_respond", {
    _alert_id: id,
    _action: "accept",
    _responder_name: "Officer Thabo, car 12",
    _eta_minutes: 6,
  });
  check("the chosen company can accept with officer and ETA", !accErr, accErr?.message);
  const { data: sNote } = await admin
    .from("notifications")
    .select("body")
    .eq("user_id", student.userId)
    .eq("event_type", "security_alert_company_accepted");
  check(
    "the student is told who is coming and when",
    (sNote ?? []).some(
      (n: { body?: string | null }) =>
        String(n.body).includes("Officer Thabo") && String(n.body).includes("6 min"),
    ),
  );
  const { data: oNote } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", owner.userId)
    .eq("event_type", "security_alert_company_accepted");
  check("the residence team is told the company accepted", (oNote ?? []).length === 1);
  const { data: afterAcc } = await student.client
    .from("security_alerts")
    .select("status, company_status, company_eta_minutes")
    .eq("id", id)
    .single();
  check(
    "the student's alert shows accepted with the ETA",
    afterAcc?.status === "acknowledged" &&
      afterAcc?.company_status === "accepted" &&
      afterAcc?.company_eta_minutes === 6,
  );

  const { error: sceneErr } = await guardA.client.rpc("security_company_respond", {
    _alert_id: id,
    _action: "on_scene",
  });
  check("the company can mark the officer as arrived", !sceneErr, sceneErr?.message);
  const { error: noNote } = await guardA.client.rpc("security_company_respond", {
    _alert_id: id,
    _action: "resolved",
    _note: " ",
  });
  check("closing needs a note", !!noNote);
  const { error: closeErr } = await guardA.client.rpc("security_company_respond", {
    _alert_id: id,
    _action: "resolved",
    _note: "Intruder left, gate secured",
  });
  check("the company can close with a note", !closeErr, closeErr?.message);
  const { data: closed } = await admin
    .from("security_alerts")
    .select("status, company_status, resolution_note")
    .eq("id", id)
    .single();
  check(
    "the alert is closed with the company's note",
    closed?.status === "resolved" &&
      closed?.company_status === "closed" &&
      String(closed?.resolution_note).includes("gate secured"),
  );

  const { data: tl } = await student.client
    .from("security_alert_events")
    .select("event")
    .eq("alert_id", id)
    .order("created_at");
  const evs = (tl ?? []).map((e: { event: string }) => e.event);
  check(
    "the student sees the full response timeline in order",
    JSON.stringify(evs) ===
      JSON.stringify([
        "raised",
        "team_notified",
        "company_notified",
        "company_accepted",
        "company_on_scene",
        "resolved",
      ]),
    evs.join(","),
  );
  const { data: tlB } = await guardB.client
    .from("security_alert_events")
    .select("id")
    .eq("alert_id", id);
  check("another company cannot see the timeline", (tlB ?? []).length === 0);
  const { error: forgeEv } = await guardA.client
    .from("security_alert_events")
    .insert({ alert_id: id, actor: "security_company", event: "company_on_scene" });
  check("nobody can write timeline steps directly", !!forgeEv);

  const { data: id2 } = await other.client.rpc("raise_security_alert", { _alert_type: "medical" });
  if (id2) alertIds.push(id2 as string);
  const { data: row2 } = await admin
    .from("security_alerts")
    .select("company_status")
    .eq("id", id2)
    .single();
  const { data: tl2 } = await other.client
    .from("security_alert_events")
    .select("event")
    .eq("alert_id", id2);
  check(
    "a residence with no company is honestly marked as not sent to a company",
    row2?.company_status === "none" &&
      (tl2 ?? []).some((e: { event: string }) => e.event === "no_company"),
  );

  await admin.from("security_companies").update({ status: "suspended" }).eq("id", coA!.id);
  const { data: listSusp } = await guardA.client.rpc("security_company_alerts");
  check("a suspended company loses access to its alerts", (listSusp ?? []).length === 0);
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
