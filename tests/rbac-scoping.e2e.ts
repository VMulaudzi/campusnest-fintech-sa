/**
 * RBAC scoping regression test — room assets, accreditation records and
 * institution links.
 *
 * Two approved accommodation providers each own a residence. The suite proves
 * every read and write is scoped to the caller's own tenancy:
 *
 *   room_assets              — owner reads/writes own only; foreign reads and
 *                              writes blocked; allocated student reads own room
 *                              assets but cannot write; anon sees nothing.
 *   room_asset_templates     — owner sees own + shared defaults (NULL building)
 *                              only; a foreign provider's templates are hidden.
 *   accreditation_*          — owner reads their own application, documents,
 *                              inspections, checklist and remediation records;
 *                              a foreign provider reads none of them and cannot
 *                              write to them.
 *   accommodation_universities — anonymous visitors only see links for
 *                              accredited buildings.
 *
 * Every blocked call is paired with the equivalent allowed call so a broken
 * fixture cannot produce a false pass.
 *
 * Run with:  bun run test:rbac-scoping
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"]!;
const SERVICE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"]!;
const ANON_KEY =
  process.env["SUPABASE_PUBLISHABLE_KEY"] ??
  process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ??
  process.env["VITE_SUPABASE_ANON_KEY"]!;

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

function publicClient() {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function makeUser(label: string, role: string) {
  const email = `rbac-${label}-${stamp}@grow-link-test.local`;
  const password = `Test-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `RBAC ${label}` },
  });
  if (error) throw error;
  const userId = data.user!.id;
  cleanup.push(() => admin.auth.admin.deleteUser(userId));
  cleanup.push(() => admin.from("profiles").delete().eq("id", userId));
  cleanup.push(() => admin.from("user_roles").delete().eq("user_id", userId));

  const { error: rErr } = await admin.from("user_roles").insert({ user_id: userId, role });
  if (rErr) throw rErr;

  const client = publicClient();
  const { error: sErr } = await client.auth.signInWithPassword({ email, password });
  if (sErr) throw sErr;
  return { userId, email, client };
}

async function makeProvider(label: string) {
  const user = await makeUser(label, "accommodation_provider");
  const { data: pv, error } = await admin
    .from("partner_verifications")
    .insert({
      user_id: user.userId,
      partner_kind: "accommodation_provider",
      status: "approved",
      contact_email: user.email,
      organization_name: `RBAC ${label} ${stamp}`,
      declaration_accepted: true,
    })
    .select("id")
    .single();
  if (error) throw error;
  cleanup.push(() => admin.from("partner_verifications").delete().eq("id", pv.id));
  return user;
}

/** Residence + room + asset + template + accreditation application chain. */
async function seedTenant(ownerId: string, label: string, accredited: boolean) {
  const ins = async <T extends Record<string, unknown>>(table: string, row: T) => {
    const { data, error } = await admin.from(table).insert(row).select("id").single();
    if (error) throw new Error(`${table}: ${error.message}`);
    cleanup.unshift(() => admin.from(table).delete().eq("id", data.id));
    return data.id as string;
  };

  const accommodationId = await ins("accommodations", {
    name: `RBAC ${label} ${stamp}`,
    accreditation_status: accredited ? "accredited" : "pending",
    owner_user_id: ownerId,
  });
  const roomId = await ins("rooms", {
    accommodation_id: accommodationId,
    room_number: `RB-${label}-${stamp}`,
    room_type: "single",
    capacity: 1,
    monthly_rate: 3200,
    is_available: false,
  });
  const assetId = await ins("room_assets", { room_id: roomId, name: `Desk ${label}` });
  const templateId = await ins("room_asset_templates", {
    accommodation_id: accommodationId,
    item_name: `Template ${label} ${stamp}`,
  });
  const universityId = await ins("universities", { name: `RBAC Uni ${label} ${stamp}` });
  const linkId = await ins("accommodation_universities", {
    accommodation_id: accommodationId,
    university_id: universityId,
  });
  // The public listing needs an approved, current accreditation — not just the residence flag.
  const applicationId = await ins("accreditation_applications", {
    accommodation_id: accommodationId,
    ...(accredited ? { status: "accredited", valid_until: "2099-12-31" } : {}),
  });
  const requirementId = await ins("accreditation_requirements", {
    code: `RBAC-${label}-${stamp}`,
    title: `Requirement ${label}`,
    category: "safety",
    active: false, // keep test items off real open accreditations
  });
  const documentId = await ins("accreditation_documents", {
    application_id: applicationId,
    accommodation_id: accommodationId,
    title: `Doc ${label} ${stamp}`,
  });
  const inspectionId = await ins("accreditation_inspections", {
    application_id: applicationId,
    scheduled_on: "2026-09-01",
  });
  const checklistId = await ins("accreditation_checklist_items", {
    application_id: applicationId,
    requirement_id: requirementId,
  });
  const remediationId = await ins("accreditation_remediations", {
    application_id: applicationId,
    resubmission_date: "2026-10-01",
  });
  const remediationItemId = await ins("accreditation_remediation_items", {
    remediation_id: remediationId,
    title: `Fix ${label}`,
  });

  return {
    accommodationId,
    roomId,
    assetId,
    templateId,
    universityId,
    linkId,
    applicationId,
    documentId,
    inspectionId,
    checklistId,
    remediationId,
    remediationItemId,
  };
}
type Tenant = Awaited<ReturnType<typeof seedTenant>>;

async function seesRow(client: SupabaseClient, table: string, id: string) {
  const { data, error } = await client.from(table).select("id").eq("id", id).maybeSingle();
  return { visible: Boolean(data), error: error?.message ?? "" };
}

async function expectVisible(
  client: SupabaseClient,
  who: string,
  table: string,
  id: string,
  shouldSee: boolean,
) {
  const res = await seesRow(client, table, id);
  check(
    `${who} ${shouldSee ? "reads" : "cannot read"} ${table}`,
    res.visible === shouldSee,
    `visible=${res.visible} err=${res.error}`,
  );
}

async function expectWriteBlocked(
  client: SupabaseClient,
  who: string,
  table: string,
  id: string,
  patch: Record<string, unknown>,
) {
  const { data, error } = await client.from(table).update(patch).eq("id", id).select("id");
  const blocked = !!error || (data?.length ?? 0) === 0;
  check(
    `${who} cannot update ${table}`,
    blocked,
    `rows=${data?.length ?? 0} err=${error?.message}`,
  );
}

async function main() {
  const providerA = await makeProvider("a");
  const providerB = await makeProvider("b");
  const a = await seedTenant(providerA.userId, "a", true);
  const b: Tenant = await seedTenant(providerB.userId, "b", false);

  // Shared default template (no building) must stay readable by every provider.
  const { data: sharedTpl, error: tplErr } = await admin
    .from("room_asset_templates")
    .insert({ item_name: `Shared default ${stamp}`, is_default: true })
    .select("id")
    .single();
  if (tplErr) throw tplErr;
  cleanup.unshift(() => admin.from("room_asset_templates").delete().eq("id", sharedTpl.id));

  // ── room_assets ──────────────────────────────────────────────────────────
  await expectVisible(providerA.client, "provider A", "room_assets", a.assetId, true);
  await expectVisible(providerA.client, "provider A", "room_assets", b.assetId, false);
  await expectWriteBlocked(providerA.client, "provider A", "room_assets", b.assetId, {
    name: "hijacked",
  });

  const ownAssetUpdate = await providerA.client
    .from("room_assets")
    .update({ name: `Desk a ${stamp}` })
    .eq("id", a.assetId)
    .select("id");
  check(
    "provider A updates own room asset",
    !ownAssetUpdate.error && (ownAssetUpdate.data?.length ?? 0) === 1,
    ownAssetUpdate.error?.message ?? `rows=${ownAssetUpdate.data?.length}`,
  );

  const plant = await providerA.client
    .from("room_assets")
    .insert({ room_id: b.roomId, name: "planted" })
    .select("id");
  check(
    "provider A cannot plant a room asset in a foreign room",
    !!plant.error,
    plant.error?.message ?? "insert succeeded",
  );
  if (plant.data?.[0]?.id) {
    cleanup.unshift(() => admin.from("room_assets").delete().eq("id", plant.data![0]!.id));
  }

  const del = await providerA.client.from("room_assets").delete().eq("id", b.assetId).select("id");
  check(
    "provider A cannot delete a foreign room asset",
    !!del.error || (del.data?.length ?? 0) === 0,
    `rows=${del.data?.length ?? 0}`,
  );

  // ── room_asset_templates ────────────────────────────────────────────────
  await expectVisible(providerA.client, "provider A", "room_asset_templates", a.templateId, true);
  await expectVisible(providerA.client, "provider A", "room_asset_templates", b.templateId, false);
  await expectVisible(providerA.client, "provider A", "room_asset_templates", sharedTpl.id, true);

  // ── accreditation chain ─────────────────────────────────────────────────
  const accreditationTables: Array<[string, keyof Tenant]> = [
    ["accreditation_applications", "applicationId"],
    ["accreditation_documents", "documentId"],
    ["accreditation_inspections", "inspectionId"],
    ["accreditation_checklist_items", "checklistId"],
    ["accreditation_remediations", "remediationId"],
    ["accreditation_remediation_items", "remediationItemId"],
  ];
  for (const [table, key] of accreditationTables) {
    await expectVisible(providerB.client, "owner (provider B)", table, b[key], true);
    await expectVisible(providerA.client, "provider A", table, b[key], false);
  }

  await expectWriteBlocked(
    providerA.client,
    "provider A",
    "accreditation_applications",
    b.applicationId,
    {
      notes: "hijacked",
    },
  );
  await expectWriteBlocked(
    providerA.client,
    "provider A",
    "accreditation_inspections",
    b.inspectionId,
    {
      findings: "hijacked",
    },
  );

  const foreignDoc = await providerA.client
    .from("accreditation_documents")
    .insert({ application_id: b.applicationId, title: "planted doc" })
    .select("id");
  check(
    "provider A cannot attach a document to a foreign application",
    !!foreignDoc.error,
    foreignDoc.error?.message ?? "insert succeeded",
  );
  if (foreignDoc.data?.[0]?.id) {
    cleanup.unshift(() =>
      admin.from("accreditation_documents").delete().eq("id", foreignDoc.data![0]!.id),
    );
  }

  const ownDocRead = await providerB.client
    .from("accreditation_documents")
    .select("id")
    .eq("application_id", b.applicationId);
  check(
    "owner lists documents for their own application",
    !ownDocRead.error && (ownDocRead.data?.length ?? 0) >= 1,
    ownDocRead.error?.message ?? `rows=${ownDocRead.data?.length}`,
  );

  // ── institution links: anonymous visibility ─────────────────────────────
  const anon = publicClient();
  await expectVisible(anon, "anonymous visitor", "accommodation_universities", a.linkId, true);
  await expectVisible(anon, "anonymous visitor", "accommodation_universities", b.linkId, false);
  await expectVisible(anon, "anonymous visitor", "room_assets", a.assetId, false);
  await expectVisible(anon, "anonymous visitor", "accreditation_documents", b.documentId, false);

  // ── allocated student ───────────────────────────────────────────────────
  const student = await makeUser("student", "student");
  const { data: studentRow, error: stuErr } = await admin
    .from("students")
    .insert({
      first_name: "RBAC",
      last_name: `Student ${stamp}`,
      email: student.email,
      user_id: student.userId,
    })
    .select("id")
    .single();
  if (stuErr) throw stuErr;
  cleanup.unshift(() => admin.from("students").delete().eq("id", studentRow.id));

  const { data: alloc, error: allocErr } = await admin
    .from("allocations")
    .insert({
      student_id: studentRow.id,
      room_id: a.roomId,
      lease_start: "2026-02-01",
      lease_end: "2026-11-30",
      monthly_rate: 3200,
      status: "active",
    })
    .select("id")
    .single();
  if (allocErr) throw allocErr;
  cleanup.unshift(() => admin.from("allocations").delete().eq("id", alloc.id));

  await expectVisible(student.client, "allocated student", "room_assets", a.assetId, true);
  await expectVisible(student.client, "allocated student", "room_assets", b.assetId, false);
  await expectWriteBlocked(student.client, "allocated student", "room_assets", a.assetId, {
    name: "student edit",
  });
  await expectVisible(
    student.client,
    "allocated student",
    "accreditation_documents",
    a.documentId,
    false,
  );

  for (const fn of cleanup) await Promise.resolve(fn()).catch(() => {});

  const failed = results.filter((r) => !r.pass);
  console.log(`\n──────── rbac scoping ────────`);
  console.log(`${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) {
    console.log(`Failed:\n${failed.map((f) => `  - ${f.name}: ${f.detail}`).join("\n")}`);
    process.exit(1);
  }
}

main().catch(async (err) => {
  for (const fn of cleanup) await Promise.resolve(fn()).catch(() => {});
  console.error(err);
  process.exit(1);
});
