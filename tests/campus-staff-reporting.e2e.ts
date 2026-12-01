/**
 * Staff repair reporting and close-out feedback (Campus Maintenance).
 *
 * - Any university staff member reports staff-accommodation / office / campus repairs; the request is routed to a team.
 * - Staff see only their own requests and no housing data; general staff and technicians hold no app role.
 * - Only members of the allocated team (or facilities managers) can update or close a job; closing needs a note.
 * - Closing notifies the person who reported it and the facilities manager.
 *
 * Run with:  bun tests/campus-staff-reporting.e2e.ts
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ANON = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
let failed = 0;
const check = (name: string, pass: boolean, detail = "") => { if (!pass) failed++; console.log(`${pass ? "PASS" : "FAIL"}  ${name}${!pass && detail ? ` — ${detail}` : ""}`); };
const cleanup: Array<() => PromiseLike<unknown>> = [];
const stamp = Date.now();
async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>, what: string): Promise<T> {
  const { data, error } = await p; if (error) throw new Error(`${what}: ${error.message}`); return data;
}
const userIds: string[] = [];

try {
  const uni = await must(admin.from("universities").insert({ name: `Staff Repairs Test University ${stamp}`, short_code: `SR${stamp % 10000}` } as never).select("id").single(), "uni") as { id: string };
  cleanup.push(() => admin.from("universities").delete().eq("id", uni.id));
  const campus = await must(admin.from("campuses").insert({ name: `SR Campus ${stamp}`, institution: "SR University", university_id: uni.id } as never).select("id").single(), "campus") as { id: string };
  cleanup.unshift(() => admin.from("campuses").delete().eq("id", campus.id));
  const acc = await must(admin.from("accommodations").insert({ name: `SR Residence ${stamp}`, campus_id: campus.id } as never).select("id").single(), "residence") as { id: string };
  cleanup.unshift(() => admin.from("accommodations").delete().eq("id", acc.id));
  const village = await must(admin.from("campus_facilities").insert({ university_id: uni.id, name: "Staff Village", facility_type: "staff_accommodation" } as never).select("id").single(), "facility") as { id: string };
  cleanup.unshift(() => admin.from("campus_facilities").delete().eq("id", village.id));

  async function person(tag: string, opts: { role?: string; departments: string[] }): Promise<{ c: SupabaseClient; id: string }> {
    const email = `sr-${tag}-${stamp}@grow-link-test.local`;
    const password = `Test-${crypto.randomUUID()}`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `SR ${tag}` } });
    if (error) throw error;
    const uid = data.user!.id;
    userIds.push(uid);
    cleanup.push(() => admin.auth.admin.deleteUser(uid));
    cleanup.unshift(() => admin.from("user_roles").delete().eq("user_id", uid));
    cleanup.unshift(() => admin.from("staff_university_assignments").delete().eq("user_id", uid));
    await admin.from("user_roles").delete().eq("user_id", uid);
    if (opts.role) await must(admin.from("user_roles").insert({ user_id: uid, role: opts.role } as never), "role");
    await must(admin.from("staff_university_assignments").insert({ user_id: uid, university_id: uni.id, departments: opts.departments } as never), "assignment");
    const c = createClient(URL, ANON, { auth: { persistSession: false } });
    const s = await c.auth.signInWithPassword({ email, password });
    if (s.error) throw s.error;
    return { c, id: uid };
  }

  const staff = await person("staff", { departments: ["staff"] });
  const colleague = await person("colleague", { departments: ["staff"] });
  const tech = await person("tech", { departments: ["maintenance"] });
  const otherTech = await person("othertech", { departments: ["maintenance"] });
  const manager = await person("manager", { role: "university_staff", departments: ["facilities"] });

  const team = await must(admin.from("campus_maintenance_teams").insert({ university_id: uni.id, name: "Plumbing team", trade: "plumbing", member_ids: [tech.id] } as never).select("id").single(), "team") as { id: string };
  cleanup.unshift(() => admin.from("campus_maintenance_teams").delete().eq("id", team.id));
  const rule = await must(admin.from("campus_assignment_rules").insert({ university_id: uni.id, team_id: team.id, zone_type: "staff_accommodation" } as never).select("id").single(), "rule") as { id: string };
  cleanup.unshift(() => admin.from("campus_assignment_rules").delete().eq("id", rule.id));
  const housingIssue = await must(admin.from("maintenance_requests").insert({ accommodation_id: acc.id, title: "Residence leak", category: "plumbing" } as never).select("id").single(), "housing issue") as { id: string };
  cleanup.unshift(() => admin.from("maintenance_requests").delete().eq("id", housingIssue.id));
  const otherIssue = await must(admin.from("campus_maintenance_issues").insert({ university_id: uni.id, zone_type: "library", item_code: "lib_light", title: "Library light", reported_by: manager.id } as never).select("id").single(), "other issue") as { id: string };
  cleanup.unshift(() => admin.from("campus_maintenance_issues").delete().eq("id", otherIssue.id));
  cleanup.unshift(() => admin.from("notifications").delete().in("user_id", userIds));

  // Report
  const rep = await staff.c.rpc("report_campus_issue" as never, {
    _zone_type: "staff_accommodation", _item_code: "stf_geyser", _title: "Geyser / no hot water", _facility_id: village.id, _location_detail: "House 4", _priority: "high", _trade: "plumbing",
  } as never);
  check("staff member reports a staff-accommodation repair", !rep.error && typeof rep.data === "string", rep.error?.message);
  const issueId = rep.data as unknown as string;
  cleanup.unshift(() => admin.from("campus_maintenance_issues").delete().eq("id", issueId));
  const row = (await admin.from("campus_maintenance_issues").select("team_id, reported_by, source, location_detail, status").eq("id", issueId).single()).data as Record<string, unknown> | null;
  check("the request is routed to the plumbing team", row?.team_id === team.id);
  check("the request records who reported it and the exact spot", row?.reported_by === staff.id && row?.location_detail === "House 4" && row?.source === "staff_report");

  const officeRep = await colleague.c.rpc("report_campus_issue" as never, { _zone_type: "office", _item_code: "off_socket", _title: "Power socket dead", _location_detail: "Office B204" } as never);
  check("staff can report office repairs too", !officeRep.error, officeRep.error?.message);
  if (officeRep.data) cleanup.unshift(() => admin.from("campus_maintenance_issues").delete().eq("id", officeRep.data as unknown as string));
  const badFacility = await staff.c.rpc("report_campus_issue" as never, { _zone_type: "office", _item_code: "off_socket", _title: "x", _facility_id: crypto.randomUUID() } as never);
  check("staff cannot file against a building that isn't on their campus", !!badFacility.error);
  const residenceZone = await staff.c.rpc("report_campus_issue" as never, { _zone_type: "student_residence", _item_code: "x", _title: "x" } as never);
  check("staff cannot report into student residences", !!residenceZone.error);

  // Visibility
  const sees = async (c: SupabaseClient, table: string, id: string) => ((await c.from(table).select("id").eq("id", id)).data ?? []).length === 1;
  check("staff sees their own request", await sees(staff.c, "campus_maintenance_issues", issueId));
  check("a colleague does not see someone else's request", !(await sees(colleague.c, "campus_maintenance_issues", issueId)));
  check("staff do not see other campus requests", !(await sees(staff.c, "campus_maintenance_issues", otherIssue.id)));
  check("staff do not see residences", !(await sees(staff.c, "accommodations", acc.id)));
  check("staff do not see residence maintenance", !(await sees(staff.c, "maintenance_requests", housingIssue.id)));
  check("technician does not see residence maintenance", !(await sees(tech.c, "maintenance_requests", housingIssue.id)));
  check("technician sees their team's job", await sees(tech.c, "campus_maintenance_issues", issueId));
  check("technician does not see other teams' or unrouted jobs", !(await sees(tech.c, "campus_maintenance_issues", otherIssue.id)));
  check("a technician on another team does not see the job", !(await sees(otherTech.c, "campus_maintenance_issues", issueId)));
  check("staff see campus building names to report against", await sees(staff.c, "campus_facilities", village.id));

  // Direct writes are blocked
  const directIns = await staff.c.from("campus_maintenance_issues").insert({ university_id: uni.id, zone_type: "office", item_code: "off_socket", title: "x" } as never);
  check("staff cannot write campus requests directly", !!directIns.error);
  const directUpd = await tech.c.from("campus_maintenance_issues").update({ status: "resolved" } as never).eq("id", issueId).select("id");
  check("technician cannot change a job directly (must use close-out)", (directUpd.data ?? []).length === 0);

  // Close-out
  const staffClose = await staff.c.rpc("update_campus_job" as never, { _issue_id: issueId, _status: "resolved", _note: "done" } as never);
  check("the reporter cannot close their own request", !!staffClose.error);
  const otherClose = await otherTech.c.rpc("update_campus_job" as never, { _issue_id: issueId, _status: "resolved", _note: "done" } as never);
  check("a technician from another team cannot close the job", !!otherClose.error);
  const noNote = await tech.c.rpc("update_campus_job" as never, { _issue_id: issueId, _status: "resolved", _note: "  " } as never);
  check("closing without saying what was done is refused", !!noNote.error);
  const start = await tech.c.rpc("update_campus_job" as never, { _issue_id: issueId, _status: "in_progress" } as never);
  check("allocated technician starts work", !start.error, start.error?.message);
  const close = await tech.c.rpc("update_campus_job" as never, { _issue_id: issueId, _status: "resolved", _note: "Replaced geyser element", _cost: 850 } as never);
  check("allocated technician closes the job with a note", !close.error, close.error?.message);
  const after = (await admin.from("campus_maintenance_issues").select("status, closed_by, response_notes, cost, resolved_at").eq("id", issueId).single()).data as Record<string, unknown> | null;
  check("job is closed, stamped and costed", after?.status === "resolved" && after?.closed_by === tech.id && !!after?.resolved_at && Number(after?.cost) === 850);
  const again = await tech.c.rpc("update_campus_job" as never, { _issue_id: issueId, _status: "in_progress" } as never);
  check("a closed job cannot be reopened through close-out", !!again.error);

  // Feedback
  const notes = (await admin.from("notifications").select("user_id, event_type, body").in("user_id", userIds).filter("metadata->>campus_issue_id", "eq", issueId)).data as { user_id: string; event_type: string; body: string }[] ?? [];
  check("the technician was told about the new job", notes.some((n) => n.user_id === tech.id && n.event_type === "campus_issue_assigned"));
  const toReporter = notes.find((n) => n.user_id === staff.id && n.event_type === "campus_issue_closed");
  check("the person who reported it gets close-out feedback with the note", !!toReporter && toReporter.body.includes("Replaced geyser element"), JSON.stringify(notes));
  check("the facilities manager gets close-out feedback", notes.some((n) => n.user_id === manager.id && n.event_type === "campus_issue_closed_manager"));
  check("a colleague who didn't report it gets nothing", !notes.some((n) => n.user_id === colleague.id));
  const reporterReads = (await staff.c.from("notifications").select("id").eq("event_type", "campus_issue_closed")).data ?? [];
  check("the reporter can read their feedback", reporterReads.length >= 1);
} finally {
  for (const fn of cleanup) { try { await fn(); } catch { /* ignore */ } }
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll staff repair checks passed");
process.exit(failed ? 1 : 0);
