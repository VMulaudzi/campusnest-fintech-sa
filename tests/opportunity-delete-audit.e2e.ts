/**
 * End-to-end test: deleting an opportunity writes an audit trail entry, and
 * only authorized roles can read that deletion metadata.
 *
 * Checks:
 *   - employer deleting their own listing produces a nexus_audit_log entry
 *     with action/entity/label/actor/old_value captured
 *   - an admin deleting a listing is attributed to that admin
 *   - deleting a staged (inactive) draft is logged as "discarded"
 *   - super_admin / campus_admin / finance_officer can read the entry
 *   - employer (incl. the one who did the delete), student, and anonymous
 *     callers cannot read any deletion metadata
 *   - the log is append-only for signed-in users (no update / no delete)
 *
 * Run with:  bun run test:opportunity-delete-audit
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
  const email = `delaudit-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `Del Audit ${label}` },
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
  return { userId, email, client };
}

async function makeOrg(ownerId: string, label: string) {
  const { data, error } = await admin
    .from("employer_orgs")
    .insert({
      name: `Del Audit ${label} ${stamp}`,
      owner_user_id: ownerId,
      is_verified: true,
      contact_email: `orgaudit-${label}-${stamp}@grow-link-test.local`,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("employer_orgs").delete().eq("id", data.id));
  return data.id as string;
}

async function seedListing(opts: {
  postedBy: string | null;
  employerId: string | null;
  isActive: boolean;
  source?: string;
  label: string;
}) {
  const { data, error } = await admin
    .from("opportunities")
    .insert({
      type: "internship",
      title: `Del Audit ${opts.label} ${stamp}`,
      provider_org: "Del Audit Co",
      description: "delete-audit fixture",
      source: opts.source ?? "employer",
      is_active: opts.isActive,
      posted_by: opts.postedBy,
      employer_id: opts.employerId,
    })
    .select("id, title")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("opportunities").delete().eq("id", data.id));
  cleanup.push(() => admin.from("nexus_audit_log").delete().eq("entity_id", data.id));
  return data as { id: string; title: string };
}

/** Reads the audit trail with the service role so RLS cannot mask rows. */
async function auditFor(entityId: string) {
  const { data, error } = await admin
    .from("nexus_audit_log")
    .select(
      "id, entity, entity_id, entity_label, action, actor_user_id, actor_email, summary, old_value, created_at",
    )
    .eq("entity_id", entityId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** True when a signed-in/anon client cannot see the given audit row. */
async function cannotRead(client: SupabaseClient, auditId: string) {
  const { data, error } = await client.from("nexus_audit_log").select("id").eq("id", auditId);
  return { hidden: Boolean(error) || (data ?? []).length === 0, error };
}

async function main() {
  const employer = await makeUser("employer", "employer");
  const student = await makeUser("student", "student");
  const superAdmin = await makeUser("superadmin", "super_admin");
  const campusAdmin = await makeUser("campusadmin", "campus_admin");
  const finance = await makeUser("finance", "finance_officer");
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const org = await makeOrg(employer.userId, "org");

  // ---------- 1. employer deletes their own published listing ----------
  const live = await seedListing({
    postedBy: employer.userId,
    employerId: org,
    isActive: true,
    label: "live",
  });
  const { error: delErr } = await employer.client.from("opportunities").delete().eq("id", live.id);
  check("employer deleted their own published listing", !delErr, delErr?.message ?? "");

  const liveAudit = (await auditFor(live.id)).find((r) => r.action === "deleted");
  check(
    "deletion wrote an audit entry",
    Boolean(liveAudit),
    liveAudit ? "" : "no 'deleted' row in nexus_audit_log",
  );
  check(
    "audit entry is scoped to the opportunity",
    liveAudit?.entity === "opportunity",
    liveAudit?.entity ?? "",
  );
  check(
    "audit entry keeps the listing title",
    liveAudit?.entity_label === live.title,
    liveAudit?.entity_label ?? "",
  );
  check(
    "audit entry attributes the actor",
    liveAudit?.actor_user_id === employer.userId && liveAudit?.actor_email === employer.email,
    `${liveAudit?.actor_email ?? "—"} / ${liveAudit?.actor_user_id ?? "—"}`,
  );
  check(
    "audit entry snapshots the deleted row",
    Boolean(liveAudit?.old_value) &&
      (liveAudit!.old_value as Record<string, unknown>).title === live.title &&
      (liveAudit!.old_value as Record<string, unknown>).is_active === true,
    JSON.stringify(liveAudit?.old_value ?? null).slice(0, 120),
  );
  check("audit entry has a timestamp", Boolean(liveAudit?.created_at), liveAudit?.created_at ?? "");

  // ---------- 2. admin deletes a listing ----------
  const adminListing = await seedListing({
    postedBy: null,
    employerId: null,
    isActive: true,
    source: "admin",
    label: "admin",
  });
  const { error: adminDelErr } = await superAdmin.client
    .from("opportunities")
    .delete()
    .eq("id", adminListing.id);
  check("super admin deleted an admin listing", !adminDelErr, adminDelErr?.message ?? "");
  const adminAudit = (await auditFor(adminListing.id)).find((r) => r.action === "deleted");
  check(
    "admin deletion is attributed to the admin",
    adminAudit?.actor_user_id === superAdmin.userId,
    adminAudit?.actor_email ?? "no entry",
  );

  // ---------- 3. staged draft deletion is logged as discarded ----------
  const draft = await seedListing({
    postedBy: null,
    employerId: null,
    isActive: false,
    source: "ai_curated",
    label: "draft",
  });
  const { data: draftDelRows, error: draftDelErr } = await finance.client
    .from("opportunities")
    .delete()
    .eq("id", draft.id)
    .select("id");
  check(
    "finance officer discarded a staged draft",
    !draftDelErr && (draftDelRows ?? []).length === 1,
    draftDelErr?.message ?? `${(draftDelRows ?? []).length} rows`,
  );

  // campus admins have no delete rights on listings — the attempt must be a no-op
  const otherDraft = await seedListing({
    postedBy: null,
    employerId: null,
    isActive: false,
    source: "ai_curated",
    label: "draft-guard",
  });
  const { data: caRows, error: caErr } = await campusAdmin.client
    .from("opportunities")
    .delete()
    .eq("id", otherDraft.id)
    .select("id");
  check(
    "campus admin cannot delete a listing",
    Boolean(caErr) || (caRows ?? []).length === 0,
    caErr?.message ?? `${(caRows ?? []).length} rows deleted`,
  );
  check(
    "no audit entry for the blocked delete",
    (await auditFor(otherDraft.id)).every((r) => r.action !== "discarded"),
  );
  const draftAudit = (await auditFor(draft.id)).find((r) => r.action === "discarded");
  check(
    "draft deletion logged as 'discarded'",
    Boolean(draftAudit),
    draftAudit ? "" : "no 'discarded' row",
  );
  check(
    "draft audit entry is scoped to the draft",
    draftAudit?.entity === "draft",
    draftAudit?.entity ?? "",
  );

  if (!liveAudit) throw new Error("no deletion audit row to test visibility against");
  const auditId = liveAudit.id as string;

  // ---------- 4. who may read the deletion metadata ----------
  for (const [label, user] of [
    ["super admin", superAdmin],
    ["campus admin", campusAdmin],
    ["finance officer", finance],
  ] as const) {
    const { data, error } = await user.client
      .from("nexus_audit_log")
      .select("id, action, actor_email, old_value")
      .eq("id", auditId);
    check(
      `${label} can read the deletion metadata`,
      !error && (data ?? []).length === 1,
      error?.message ?? `${(data ?? []).length} rows`,
    );
    check(
      `${label} sees the actor and snapshot`,
      Boolean(data?.[0]?.actor_email) && Boolean(data?.[0]?.old_value),
      data?.[0]?.actor_email ?? "—",
    );
  }

  for (const [label, client] of [
    ["employer who performed the delete", employer.client],
    ["student", student.client],
    ["anonymous caller", anon],
  ] as const) {
    const r = await cannotRead(client, auditId);
    check(
      `${label} cannot read deletion metadata`,
      r.hidden,
      r.error?.message ?? "row was visible",
    );
  }

  const { data: empList } = await employer.client.from("nexus_audit_log").select("id").limit(5);
  check(
    "employer sees no audit rows at all",
    (empList ?? []).length === 0,
    `${(empList ?? []).length} rows`,
  );

  // ---------- 5. append-only ----------
  const { data: updRows, error: updErr } = await superAdmin.client
    .from("nexus_audit_log")
    .update({ summary: "tampered" })
    .eq("id", auditId)
    .select("id");
  check(
    "admins cannot edit an audit entry",
    Boolean(updErr) || (updRows ?? []).length === 0,
    updErr?.message ?? "update went through",
  );

  const { data: delRows, error: adelErr } = await superAdmin.client
    .from("nexus_audit_log")
    .delete()
    .eq("id", auditId)
    .select("id");
  check(
    "admins cannot delete an audit entry",
    Boolean(adelErr) || (delRows ?? []).length === 0,
    adelErr?.message ?? "delete went through",
  );

  const stillThere = await auditFor(live.id);
  check(
    "deletion audit entry survived tamper attempts",
    stillThere.some((r) => r.id === auditId && r.summary === liveAudit.summary),
  );

  for (const c of [
    employer.client,
    student.client,
    superAdmin.client,
    campusAdmin.client,
    finance.client,
  ]) {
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
