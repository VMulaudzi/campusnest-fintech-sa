/** Server-only implementation for bulk sign-in provisioning. */
import type { CandidateRow, ProvisionInput, ProvisionResult, ProvisionRow, RunLogEntry } from "@/lib/bulk-accounts";
import { phonePassword, providerBlockReasons, studentBlockReasons, studentPassword } from "@/lib/bulk-accounts";
import {
  onboardingEmailHtml,
  onboardingEmailText,
  onboardingSubject,
  type OnboardingPersona,
} from "@/lib/onboarding-email";
import {
  runSummaryHtml,
  runSummarySubject,
  runSummaryText,
} from "@/lib/bulk-run-summary";
import { sendEmail, sendSesEmail } from "@/server/email/ses.server";

/** Public site origin used for the sign-in link inside onboarding emails. */
function baseUrl(): string {
  return (
    process.env.APP_BASE_URL ||
    process.env.PUBLIC_SITE_URL ||
    "https://campusnest-fintech-sa.lovable.app"
  ).replace(/\/$/, "");
}

/**
 * Sends the welcome / next-steps email for one freshly provisioned account.
 * Never throws — a failed email must not undo a created login.
 */
async function sendOnboardingEmail(args: {
  persona: OnboardingPersona;
  name: string;
  email: string;
  tempPassword: string;
}): Promise<{ sent: boolean; error?: string }> {
  const from = process.env.APPLICATION_FROM_EMAIL || process.env.REPORT_FROM_EMAIL;
  const payload = { ...args, baseUrl: baseUrl() };
  try {
    if (from) {
      await sendEmail({
        from,
        to: [args.email],
        subject: onboardingSubject(args.persona),
        html: onboardingEmailHtml(payload),
        text: onboardingEmailText(payload),
      });
    } else {
      await sendSesEmail({
        to: [args.email],
        subject: onboardingSubject(args.persona),
        text: onboardingEmailText(payload),
        html: onboardingEmailHtml(payload),
      });
    }
    return { sent: true };
  } catch (e) {
    return { sent: false, error: (e as Error).message };
  }
}

/**
 * Emails the admin who ran the job a summary with linked/blocked counts,
 * the full CSV attached and a link back to the run history.
 * Never throws — a failed summary must not fail the run.
 */
async function sendRunSummaryEmail(
  kind: "student" | "provider",
  input: ProvisionInput,
  result: ProvisionResult,
  actor?: RunActor,
): Promise<ProvisionResult["summaryEmail"]> {
  const to = actor?.email || process.env.BULK_RUN_SUMMARY_EMAIL;
  if (!to) return { sent: false, error: "No recipient address for the run summary." };
  const from = process.env.APPLICATION_FROM_EMAIL || process.env.REPORT_FROM_EMAIL;

  const when = new Date();
  const payload = { kind, input, result, actorEmail: actor?.email ?? null, baseUrl: baseUrl(), when };
  try {
    if (from) {
      await sendEmail({
        from,
        to: [to],
        subject: runSummarySubject(payload),
        html: runSummaryHtml(payload),
        text: runSummaryText(payload),
      });
    } else {
      await sendSesEmail({
        to: [to],
        subject: runSummarySubject(payload),
        text: runSummaryText(payload),
        html: runSummaryHtml(payload),
      });
    }
    return { sent: true, to };
  } catch (e) {
    return { sent: false, to, error: (e as Error).message };
  }
}

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];

async function admin(): Promise<Admin> {
  const mod = await import("@/integrations/supabase/client.server");
  return mod.supabaseAdmin;
}

/** email (lowercase) -> auth user id, for every existing account. */
async function existingUsers(db: Admin): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (let page = 1; page <= 40; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    for (const u of data.users) if (u.email) map.set(u.email.toLowerCase(), u.id);
    if (data.users.length < 200) break;
  }
  return map;
}

export async function listStudentCandidates(): Promise<CandidateRow[]> {
  const db = await admin();
  const { data, error } = await db
    .from("students")
    .select("id, first_name, last_name, email, student_number, user_id")
    .order("last_name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((s) => ({
    id: s.id,
    label: `${s.first_name} ${s.last_name}`.trim(),
    email: s.email?.trim().toLowerCase() ?? null,
    secret: studentPassword(s.student_number),
    linked: Boolean(s.user_id),
    issue: studentBlockReasons(s.email, s.student_number)[0]?.message,
    reasons: studentBlockReasons(s.email, s.student_number),
  }));
}

export async function listProviderCandidates(): Promise<CandidateRow[]> {
  const db = await admin();
  const { data, error } = await db
    .from("accommodations")
    .select("id, name, contact_email, contact_phone, owner_user_id")
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((a) => ({
    id: a.id,
    label: a.name,
    email: a.contact_email?.trim().toLowerCase() ?? null,
    secret: phonePassword(a.contact_phone),
    linked: Boolean(a.owner_user_id),
    issue: providerBlockReasons(a.contact_email, a.contact_phone)[0]?.message,
    reasons: providerBlockReasons(a.contact_email, a.contact_phone),
  }));
}

export type { RunLogEntry };

export type RunActor = { userId?: string | null; email?: string | null };


/** Writes one audit entry per provisioning run. Never throws — logging must not fail a run. */
async function recordRun(
  kind: "student" | "provider",
  input: ProvisionInput,
  result: ProvisionResult,
  actor?: RunActor,
): Promise<void> {
  try {
    const db = await admin();
    await db.from("bulk_account_runs").insert({
      kind,
      actor_user_id: actor?.userId ?? null,
      actor_email: actor?.email ?? null,
      reset_existing: Boolean(input.resetExisting),
      send_welcome_email: input.sendWelcomeEmail !== false,
      scope: input.ids?.length ? `selected (${input.ids.length})` : "all",
      total: result.total,
      created_count: result.created,
      linked_count: result.linked,
      reset_count: result.reset,
      skipped_count: result.skipped,
      failed_count: result.failed,
      emailed_count: result.emailed,
      rows: result.rows,
    });
  } catch (e) {
    console.error("bulk account run log failed:", (e as Error).message);
  }
}

/** Most recent provisioning runs, newest first. */
export async function listRuns(limit = 50): Promise<RunLogEntry[]> {
  const db = await admin();
  const { data, error } = await db
    .from("bulk_account_runs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as RunLogEntry[];
}

type Persona = "student" | "provider";

async function ensureAccount(
  db: Admin,
  known: Map<string, string>,
  email: string,
  password: string,
  persona: Persona,
  meta: Record<string, unknown>,
  resetExisting: boolean,
): Promise<{ userId: string; outcome: ProvisionRow["outcome"] }> {
  const existing = known.get(email);
  if (existing) {
    if (resetExisting) {
      const { data: current } = await db.auth.admin.getUserById(existing);
      const { error } = await db.auth.admin.updateUserById(existing, {
        password,
        // Temporary password again -> force the owner to pick their own on next sign-in.
        user_metadata: { ...(current?.user?.user_metadata ?? {}), must_change_password: true },
      });
      if (error) throw new Error(error.message);
      return { userId: existing, outcome: "password_reset" };
    }
    return { userId: existing, outcome: "linked" };
  }
  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      ...meta,
      role_requested: persona === "student" ? "student" : "provider",
      // The password is a guessable temporary one; the app forces a change at first sign-in.
      must_change_password: true,
    },
  });
  if (error || !data.user) throw new Error(error?.message ?? "Could not create the account");
  known.set(email, data.user.id);
  return { userId: data.user.id, outcome: "created" };
}

async function grantRole(db: Admin, userId: string, role: "student" | "accommodation_provider") {
  await db.from("user_roles").upsert({ user_id: userId, role }, { onConflict: "user_id,role" });
}

export async function provisionStudents(input: ProvisionInput, actor?: RunActor): Promise<ProvisionResult> {
  const db = await admin();
  const known = await existingUsers(db);
  const candidates = (await listStudentCandidates()).filter(
    (c) => !input.ids?.length || input.ids.includes(c.id),
  );
  const rows: ProvisionRow[] = [];

  for (const c of candidates) {
    if (!c.email || !c.secret) {
      rows.push({ id: c.id, label: c.label, email: c.email ?? "—", outcome: "skipped", detail: c.issue, reasons: c.reasons });
      continue;
    }
    try {
      const { userId, outcome } = await ensureAccount(
        db, known, c.email, c.secret, "student", { full_name: c.label }, input.resetExisting,
      );
      await grantRole(db, userId, "student");
      await db.from("students").update({ user_id: userId }).eq("id", c.id);
      await db.from("profiles").upsert(
        { id: userId, email: c.email, full_name: c.label },
        { onConflict: "id" },
      );
      const { data: student } = await db.from("students").select("campus_id, year_of_study").eq("id", c.id).maybeSingle();
      await db.from("student_profiles").upsert(
        {
          user_id: userId,
          full_name: c.label,
          student_type: "resident",
          campus_id: student?.campus_id ?? null,
          year_of_study: student?.year_of_study ?? null,
        },
        { onConflict: "user_id" },
      );
      const mail =
        outcome === "created" && input.sendWelcomeEmail !== false
          ? await sendOnboardingEmail({ persona: "student", name: c.label, email: c.email, tempPassword: c.secret })
          : { sent: false as const, error: undefined };
      rows.push({ id: c.id, label: c.label, email: c.email, outcome, emailed: mail.sent, emailError: mail.error });
    } catch (e) {
      rows.push({ id: c.id, label: c.label, email: c.email, outcome: "error", detail: (e as Error).message, reasons: [{ field: "account", code: "PROVISION_FAILED", message: (e as Error).message }] });
    }
  }
  const result = summarise(rows);
  await recordRun("student", input, result, actor);
  result.summaryEmail = await sendRunSummaryEmail("student", input, result, actor);
  return result;
}

export async function provisionProviders(input: ProvisionInput, actor?: RunActor): Promise<ProvisionResult> {
  const db = await admin();
  const known = await existingUsers(db);
  const candidates = (await listProviderCandidates()).filter(
    (c) => !input.ids?.length || input.ids.includes(c.id),
  );
  const rows: ProvisionRow[] = [];

  for (const c of candidates) {
    if (!c.email || !c.secret) {
      rows.push({ id: c.id, label: c.label, email: c.email ?? "—", outcome: "skipped", detail: c.issue, reasons: c.reasons });
      continue;
    }
    try {
      const { userId, outcome } = await ensureAccount(
        db, known, c.email, c.secret, "provider", { full_name: c.label, organization_name: c.label }, input.resetExisting,
      );
      await grantRole(db, userId, "accommodation_provider");
      await db.from("accommodations").update({ owner_user_id: userId }).eq("id", c.id);
      await db.from("profiles").upsert(
        { id: userId, email: c.email, full_name: c.label, organization_name: c.label },
        { onConflict: "id" },
      );
      const mail =
        outcome === "created" && input.sendWelcomeEmail !== false
          ? await sendOnboardingEmail({ persona: "provider", name: c.label, email: c.email, tempPassword: c.secret })
          : { sent: false as const, error: undefined };
      rows.push({ id: c.id, label: c.label, email: c.email, outcome, emailed: mail.sent, emailError: mail.error });
    } catch (e) {
      rows.push({ id: c.id, label: c.label, email: c.email, outcome: "error", detail: (e as Error).message, reasons: [{ field: "account", code: "PROVISION_FAILED", message: (e as Error).message }] });
    }
  }
  const result = summarise(rows);
  await recordRun("provider", input, result, actor);
  result.summaryEmail = await sendRunSummaryEmail("provider", input, result, actor);
  return result;
}

function summarise(rows: ProvisionRow[]): ProvisionResult {
  return {
    total: rows.length,
    created: rows.filter((r) => r.outcome === "created").length,
    linked: rows.filter((r) => r.outcome === "linked").length,
    reset: rows.filter((r) => r.outcome === "password_reset").length,
    skipped: rows.filter((r) => r.outcome === "skipped").length,
    failed: rows.filter((r) => r.outcome === "error").length,
    emailed: rows.filter((r) => r.emailed).length,
    rows,
  };
}

/** Whether SES email sending is wired up for this project. */
export function emailProviderConfigured(): boolean {
  return Boolean(process.env.AWS_REGION && process.env.AWS_SES_FROM_EMAIL);
}

export type RunEmailResult = {
  attempted: number;
  sent: number;
  failed: number;
  emailedTotal: number;
  rows: ProvisionRow[];
};

/**
 * (Re)sends the welcome / onboarding email for the records of one past run and
 * persists the per-record email status back onto the run.
 */
export async function sendRunWelcomeEmails(runId: string, ids?: string[]): Promise<RunEmailResult> {
  if (!emailProviderConfigured()) throw new Error("Email provider is not connected.");
  const db = await admin();
  const { data: run, error } = await db
    .from("bulk_account_runs")
    .select("id, kind, rows")
    .eq("id", runId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!run) throw new Error("Run not found.");

  const kind = run.kind as Persona;
  const rows = ((run.rows ?? []) as unknown as ProvisionRow[]).map((r) => ({ ...r }));
  const candidates = kind === "student" ? await listStudentCandidates() : await listProviderCandidates();
  const secrets = new Map(candidates.map((c) => [c.id, c.secret]));

  let attempted = 0;
  let sent = 0;
  for (const row of rows) {
    const selected = ids?.length ? ids.includes(row.id) : !row.emailed;
    const eligible = row.outcome !== "skipped" && row.outcome !== "error" && Boolean(row.email) && row.email !== "—";
    if (!selected || !eligible) continue;
    const tempPassword = secrets.get(row.id);
    if (!tempPassword) {
      row.emailed = false;
      row.emailError = "No temporary password available for this record.";
      continue;
    }
    attempted += 1;
    const mail = await sendOnboardingEmail({
      persona: kind,
      name: row.label,
      email: row.email,
      tempPassword,
    });
    row.emailed = mail.sent;
    row.emailError = mail.error;
    if (mail.sent) sent += 1;
  }

  const emailedTotal = rows.filter((r) => r.emailed).length;
  const { error: updateError } = await db
    .from("bulk_account_runs")
    .update({ rows: rows as unknown as never, emailed_count: emailedTotal })
    .eq("id", runId);
  if (updateError) throw new Error(updateError.message);

  return { attempted, sent, failed: attempted - sent, emailedTotal, rows };
}
