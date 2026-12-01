/**
 * Bursaries driven by student application data.
 *
 * Students say who funds them and which allowances that funder covers when they
 * apply (or when a university bulk-uploads a register). This module reads that
 * application data for residents and non-residents alike, matches it to a
 * funder record and to the student's live room allocation, and lets a
 * university or funder confirm the funding month by month.
 */
type Ctx = { supabase: any; userId: string; claims?: { email?: string } | null };

type BursaryScope = {
  platformAdmin: boolean;
  funderIds: string[];
  universityIds: string[];
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const money = (v: number) => Math.round(v * 100) / 100;

export const BURSARY_CATEGORIES = [
  "accommodation",
  "living_allowance",
  "tuition",
  "books",
  "transport",
  "data",
  "meals",
  "other",
] as const;
export type BursaryCategory = (typeof BURSARY_CATEGORIES)[number];

export type FundedApplicant = {
  applicationId: string;
  studentId: string | null;
  studentName: string;
  studentNumber: string | null;
  academicYear: number;
  resident: boolean;
  residenceName: string | null;
  roomLabel: string | null;
  monthlyRent: number;
  fundingType: string | null;
  funderName: string | null;
  funderId: string | null;
  funderMatched: boolean;
  fundingReference: string | null;
  fundingAmount: number;
  categories: Record<string, number>;
  categoryTotal: number;
  categorySources: Record<string, "application" | "bulk_upload" | "funder_rule" | "room_allocation">;
  /** Human-readable explanation of where each category amount came from. */
  categoryDetails: Record<string, string>;
  fundingSource: "application" | "bulk_upload";
  universityId: string | null;
  universityName: string | null;
  bursaryId: string | null;
  confirmation: { status: string; periodMonth: string; notes: string | null } | null;
  applicationStatus: string;
};

/**
 * Every role held by this account, read with the service client so a blocked
 * or failing `has_role` call can never masquerade as "no access".
 */
async function rolesOf(ctx: Ctx): Promise<Set<string>> {
  const db = await admin();
  const { data, error } = await db.from("user_roles").select("role").eq("user_id", ctx.userId);
  if (error) throw new Error(`Your roles could not be read (${error.message}). Please try again.`);
  return new Set(((data ?? []) as any[]).map((r) => String(r.role)));
}

async function resolveBursaryScope(ctx: Ctx): Promise<BursaryScope> {
  const db = await admin();
  const roles = await rolesOf(ctx);
  const platformAdmin = ["super_admin", "finance_officer", "manager", "grow_link_admin"].some((r) => roles.has(r));
  const scoped = ["campus_admin", "university_staff", "university_approver", "funder"].some((r) => roles.has(r));

  const [funders, universities] = await Promise.all([
    db.from("funders").select("id").eq("owner_user_id", ctx.userId),
    db.from("staff_university_assignments").select("university_id").eq("user_id", ctx.userId),
  ]);

  if (!platformAdmin && !scoped && !(funders.data ?? []).length && !(universities.data ?? []).length) {
    throw new Error("Your account does not have access to bursary funding data.");
  }
  return {
    platformAdmin,
    funderIds: (funders.data ?? []).map((row: any) => row.id),
    universityIds: (universities.data ?? []).map((row: any) => row.university_id),
  };
}

function normaliseName(v: string | null | undefined) {
  return String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function monthStart(period?: string | null) {
  const d = period ? new Date(`${period.slice(0, 7)}-01T00:00:00Z`) : new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

/** Categories the student indicated, falling back to the funder's own rules. */
function resolveCategories(
  app: any,
  rules: any[],
  resident: boolean,
  monthlyRent: number,
): {
  amounts: Record<string, number>;
  sources: FundedApplicant["categorySources"];
  details: Record<string, string>;
} {
  const declaredSource: "application" | "bulk_upload" =
    app.funding_source === "bulk_upload" ? "bulk_upload" : "application";
  const raw = (app.funding_categories ?? {}) as Record<string, unknown>;
  const declared: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!(BURSARY_CATEGORIES as readonly string[]).includes(key)) continue;
    const amount = num(value);
    if (amount > 0) declared[key] = money(amount);
  }
  if (Object.keys(declared).length) {
    const detail =
      declaredSource === "bulk_upload"
        ? "Captured on the bulk upload spreadsheet for this student."
        : "Indicated by the student on their housing application form.";
    return {
      amounts: declared,
      sources: Object.fromEntries(Object.keys(declared).map((key) => [key, declaredSource])),
      details: Object.fromEntries(Object.keys(declared).map((key) => [key, detail])),
    };
  }

  const out: Record<string, number> = {};
  const details: Record<string, string> = {};
  for (const rule of rules) {
    if (rule.applies_to === "resident" && !resident) continue;
    if (rule.applies_to === "non_resident" && resident) continue;
    let amount = num(rule.monthly_amount);
    let capped = false;
    if (rule.category === "accommodation") {
      if (!resident) continue;
      const rent = monthlyRent > 0 ? monthlyRent : 0;
      const next = rent > 0 ? Math.min(rent, amount || rent) : amount;
      capped = rent > 0 && next < amount;
      amount = next;
    }
    if (rule.category === "transport" && resident) continue;
    if (amount > 0) {
      out[rule.category] = money(amount);
      const scope =
        rule.applies_to === "resident"
          ? "residents"
          : rule.applies_to === "non_resident"
            ? "non-residents"
            : "all funded students";
      details[rule.category] =
        `Funder allowance rule for ${scope}${rule.locked ? " (locked)" : ""}.` +
        (capped ? " Capped at the student's monthly rent." : "");
    }
  }
  const sources: FundedApplicant["categorySources"] = Object.fromEntries(
    Object.keys(out).map((key) => [key, "funder_rule"]),
  );
  if (!Object.keys(out).length && resident && monthlyRent > 0) {
    out.accommodation = money(monthlyRent);
    sources.accommodation = "room_allocation";
    details.accommodation = "No declared amount or funder rule — taken from the active room allocation rent.";
  }
  return { amounts: out, sources, details };
}

/**
 * Every application that names a funder for the year, with the student's
 * residency, the funder match and the allowance categories they indicated.
 */
export async function listFundedApplicants(
  ctx: Ctx,
  input: { academicYear?: number | null; periodMonth?: string | null; funderId?: string | null },
) {
  const db = await admin();
  const scope = await resolveBursaryScope(ctx);
  const year = input.academicYear ?? new Date().getFullYear();
  const period = monthStart(input.periodMonth);

  const [appsRes, fundersRes, allocRes, bursRes, confRes, rulesRes] = await Promise.all([
    db
      .from("applications")
      .select(
        "id, student_id, academic_year, status, applicant_full_name, funding_type, funder_name, funding_reference, funding_amount, funding_categories, funding_source",
      )
      .eq("academic_year", year)
      .order("created_at", { ascending: false }),
    db.from("funders").select("id, name"),
    db
      .from("allocations")
      .select("student_id, status, monthly_rate, rooms(room_number, accommodations(name))")
      .eq("status", "active"),
    db.from("bursaries").select("id, student_id, funder_id, academic_year").eq("academic_year", year),
    db.from("bursary_confirmations").select("*").eq("period_month", period),
    db.from("funder_allowance_rules").select("*").eq("academic_year", year),
  ]);

  const apps = (appsRes.data ?? []) as any[];
  const allFunders = (fundersRes.data ?? []) as { id: string; name: string }[];
  const funders = scope.platformAdmin ? allFunders : allFunders.filter((f) => scope.funderIds.includes(f.id));
  const funderByName = new Map(allFunders.map((f) => [normaliseName(f.name), f]));

  const allocByStudent = new Map<string, any>();
  for (const a of (allocRes.data ?? []) as any[]) if (a.student_id) allocByStudent.set(a.student_id, a);

  const bursaryByStudent = new Map<string, any>();
  for (const b of (bursRes.data ?? []) as any[]) bursaryByStudent.set(b.student_id, b);

  const confByStudent = new Map<string, any>();
  for (const c of (confRes.data ?? []) as any[]) confByStudent.set(c.student_id, c);

  const rulesByFunder = new Map<string, any[]>();
  for (const r of (rulesRes.data ?? []) as any[]) {
    rulesByFunder.set(r.funder_id, [...(rulesByFunder.get(r.funder_id) ?? []), r]);
  }

  const studentIds = [...new Set(apps.map((a) => a.student_id).filter(Boolean))] as string[];
  const studentsRes = studentIds.length
    ? await db.from("students").select("id, first_name, last_name, student_number, campus_id, campuses(university_id, universities(name))").in("id", studentIds)
    : { data: [] };
  const students = new Map(((studentsRes.data ?? []) as any[]).map((s) => [s.id, s]));

  const rows: FundedApplicant[] = [];
  for (const app of apps) {
    const declaredFunder = String(app.funder_name ?? "").trim();
    const selfFunded = ["self", "self_funded", "parent", "private"].includes(
      String(app.funding_type ?? "").toLowerCase(),
    );
    if (!declaredFunder && (selfFunded || !app.funding_type)) continue;

    const match = funderByName.get(normaliseName(declaredFunder));
    if (input.funderId && match?.id !== input.funderId) continue;

    const alloc = app.student_id ? allocByStudent.get(app.student_id) : null;
    const resident = !!alloc;
    const monthlyRent = num(alloc?.monthly_rate);
    const rules = match ? rulesByFunder.get(match.id) ?? [] : [];
    const student = app.student_id ? students.get(app.student_id) : null;
    const universityId = student?.campuses?.university_id ?? null;
    const visibleToFunder = !!match && scope.funderIds.includes(match.id);
    const visibleToUniversity = !!universityId && scope.universityIds.includes(universityId);
    if (!scope.platformAdmin && !visibleToFunder && !visibleToUniversity) continue;
    const resolved = resolveCategories(app, rules, resident, monthlyRent);
    const categories = resolved.amounts;
    const conf = app.student_id ? confByStudent.get(app.student_id) : null;

    rows.push({
      applicationId: app.id,
      studentId: app.student_id ?? null,
      studentName:
        app.applicant_full_name ??
        (student ? `${student.first_name} ${student.last_name}` : "Unnamed applicant"),
      studentNumber: student?.student_number ?? null,
      academicYear: app.academic_year,
      resident,
      residenceName: alloc?.rooms?.accommodations?.name ?? null,
      roomLabel: alloc?.rooms?.room_number ?? null,
      monthlyRent,
      fundingType: app.funding_type ?? null,
      funderName: declaredFunder || null,
      funderId: match?.id ?? null,
      funderMatched: !!match,
      fundingReference: app.funding_reference ?? null,
      fundingAmount: num(app.funding_amount),
      categories,
      categoryTotal: money(Object.values(categories).reduce((t, v) => t + v, 0)),
      categorySources: resolved.sources,
      categoryDetails: resolved.details,
      fundingSource: app.funding_source === "bulk_upload" ? "bulk_upload" : "application",
      universityId,
      universityName: student?.campuses?.universities?.name ?? null,
      bursaryId: app.student_id ? bursaryByStudent.get(app.student_id)?.id ?? null : null,
      confirmation: conf
        ? { status: conf.status, periodMonth: conf.period_month, notes: conf.notes ?? null }
        : null,
      applicationStatus: app.status,
    });
  }

  return {
    academicYear: year,
    periodMonth: period,
    funders: scope.platformAdmin || scope.funderIds.length
      ? funders
      : allFunders.filter((f) => rows.some((row) => row.funderId === f.id)),
    scope,
    rows,
    summary: {
      total: rows.length,
      residents: rows.filter((r) => r.resident).length,
      nonResidents: rows.filter((r) => !r.resident).length,
      unmatchedFunders: rows.filter((r) => !r.funderMatched).length,
      confirmed: rows.filter((r) => r.confirmation?.status === "confirmed").length,
      pending: rows.filter((r) => (r.confirmation?.status ?? "pending") === "pending").length,
      declined: rows.filter((r) => r.confirmation?.status === "declined").length,
      monthlyValue: money(rows.reduce((t, r) => t + r.categoryTotal, 0)),
    },
  };
}

/** Open (or refresh) this month's confirmation rows for the selected students. */
export async function openMonthlyConfirmations(
  ctx: Ctx,
  input: { academicYear: number; periodMonth: string; applicationIds: string[] },
) {
  const db = await admin();
  const period = monthStart(input.periodMonth);
  const { rows } = await listFundedApplicants(ctx, {
    academicYear: input.academicYear,
    periodMonth: period,
  });
  const wanted = new Set(input.applicationIds);
  const picked = rows.filter((r) => wanted.has(r.applicationId) && r.studentId);
  if (!picked.length) throw new Error("Select at least one funded student with a linked student record.");

  const payload = picked.map((r) => ({
    student_id: r.studentId,
    funder_id: r.funderId,
    bursary_id: r.bursaryId,
    application_id: r.applicationId,
    university_id: r.universityId,
    academic_year: r.academicYear,
    period_month: period,
    resident: r.resident,
    categories: r.categories,
    total_amount: r.categoryTotal,
    status: "pending",
  }));

  const { error } = await db
    .from("bursary_confirmations")
    .upsert(payload, { onConflict: "student_id,period_month" });
  if (error) throw new Error(error.message);
  return { opened: payload.length, periodMonth: period };
}

/** A university or funder confirms (or declines) a student's funding for the month. */
export async function decideConfirmation(
  ctx: Ctx,
  input: { studentId: string; periodMonth: string; status: "confirmed" | "declined"; notes?: string | null },
) {
  const period = monthStart(input.periodMonth);
  const scope = await resolveBursaryScope(ctx);
  const db = await admin();
  const { data: confirmation } = await db
    .from("bursary_confirmations")
    .select("funder_id, university_id")
    .eq("student_id", input.studentId)
    .eq("period_month", period)
    .maybeSingle();
  if (!confirmation) throw new Error("This funding month has not been opened yet.");
  const visible = scope.platformAdmin
    || (confirmation.funder_id && scope.funderIds.includes(confirmation.funder_id))
    || (confirmation.university_id && scope.universityIds.includes(confirmation.university_id));
  if (!visible) throw new Error("This student's funding record is not available to your account.");
  const { error } = await ctx.supabase
    .from("bursary_confirmations")
    .update({
      status: input.status,
      notes: input.notes ?? null,
      confirmed_by: ctx.userId,
      confirmed_at: new Date().toISOString(),
    })
    .eq("student_id", input.studentId)
    .eq("period_month", period);
  if (error) throw new Error(error.message);

  const student = await db.from("students").select("user_id, first_name").eq("id", input.studentId).maybeSingle();
  if (student.data?.user_id) {
    await db.from("notifications").insert({
      user_id: student.data.user_id,
      title: input.status === "confirmed" ? "Your funding is confirmed" : "Your funding was not confirmed",
      body:
        input.status === "confirmed"
          ? "Your funder confirmed your allowances for this month. You will see them in your Grow-Link Pay account once they are loaded."
          : `Your funding was not confirmed for this month.${input.notes ? ` Reason: ${input.notes}` : ""}`,
      category: "payment",
      event_type: input.status === "confirmed" ? "bursary_confirmed" : "bursary_declined",
      link: "/portal/pay",
    });
  }
  return { ok: true };
}

/** Create or update the per-student bursary record from the application data. */
export async function syncBursariesFromApplications(
  ctx: Ctx,
  input: { academicYear: number; applicationIds: string[] },
) {
  const db = await admin();
  const { rows } = await listFundedApplicants(ctx, { academicYear: input.academicYear });
  const wanted = new Set(input.applicationIds);
  const picked = rows.filter((r) => wanted.has(r.applicationId) && r.studentId && r.funderId);
  if (!picked.length)
    throw new Error("Select funded students whose funder name matches a funder record on Grow-Link.");

  let created = 0;
  let updated = 0;
  for (const r of picked) {
    const months = 10;
    const values = {
      funder_id: r.funderId,
      student_id: r.studentId,
      academic_year: r.academicYear,
      total_amount: r.fundingAmount > 0 ? r.fundingAmount : money(r.categoryTotal * months),
      accommodation_amount: money((r.categories.accommodation ?? 0) * months),
      transport_amount: money((r.categories.transport ?? 0) * months),
      books_amount: money((r.categories.books ?? 0) * months),
      living_allowance_amount: money((r.categories.living_allowance ?? 0) * months),
      status: "active",
    };
    if (r.bursaryId) {
      const { error } = await db.from("bursaries").update(values).eq("id", r.bursaryId);
      if (error) throw new Error(error.message);
      updated++;
    } else {
      const { error } = await db.from("bursaries").insert(values);
      if (error) throw new Error(error.message);
      created++;
    }
  }
  return { created, updated };
}

/* ------------- Confirmed funding → Grow-Link Pay monthly batch ------------- */

/** Bursary categories mapped onto the Pay batch's funding categories. */
const PAY_CATEGORY: Record<string, string> = {
  accommodation: "accommodation",
  living_allowance: "living",
  meals: "living",
  data: "living",
  tuition: "tuition",
  books: "books",
  transport: "transport",
  other: "other",
};

export type PushToBatchResult = {
  periodMonth: string;
  students: number;
  lines: number;
  accepted: number;
  duplicates: number;
  rejected: number;
  batches: { universityName: string; reference: string | null; accepted: number; duplicates: number; rejected: number; error?: string }[];
  skipped: { studentName: string; reason: string }[];
};

/**
 * Push every confirmed monthly funding record into that university's Grow-Link
 * Pay funding batch for the same month, so the confirmed allowances follow the
 * normal approval and load-into-student-accounts flow.
 */
export async function pushConfirmedToBatch(
  ctx: Ctx,
  input: { academicYear: number; periodMonth: string; funderId?: string | null },
): Promise<PushToBatchResult> {
  const period = monthStart(input.periodMonth);
  const { rows } = await listFundedApplicants(ctx, {
    academicYear: input.academicYear,
    periodMonth: period,
    funderId: input.funderId ?? null,
  });

  const db = await admin();
  const skipped: PushToBatchResult["skipped"] = [];
  const eligible: FundedApplicant[] = [];
  for (const row of rows) {
    if (row.confirmation?.status !== "confirmed") continue;
    if (!row.studentId) { skipped.push({ studentName: row.studentName, reason: "No linked student record." }); continue; }
    if (!row.universityId) { skipped.push({ studentName: row.studentName, reason: "No university on this application." }); continue; }
    if (!row.categoryTotal) { skipped.push({ studentName: row.studentName, reason: "No allowance amounts on this record." }); continue; }
    eligible.push(row);
  }
  if (!eligible.length)
    throw new Error("There are no confirmed funding records with amounts for this month yet.");

  const [students, universities] = await Promise.all([
    db.from("students").select("id, student_number, id_number, phone, email").in("id", eligible.map((r) => r.studentId)),
    db.from("universities").select("id, name, short_code").in("id", Array.from(new Set(eligible.map((r) => r.universityId)))),
  ]);
  const studentById = new Map<string, any>((students.data ?? []).map((s: any) => [s.id, s]));
  const uniById = new Map<string, any>((universities.data ?? []).map((u: any) => [u.id, u]));

  const { openMonthlyBatch, uploadBatchRows } = await import("@/lib/pay-batches.server");

  const groups = new Map<string, FundedApplicant[]>();
  for (const row of eligible) {
    const list = groups.get(row.universityId!) ?? [];
    list.push(row);
    groups.set(row.universityId!, list);
  }

  const result: PushToBatchResult = {
    periodMonth: period,
    students: eligible.length,
    lines: 0,
    accepted: 0,
    duplicates: 0,
    rejected: 0,
    batches: [],
    skipped,
  };

  for (const [universityId, group] of groups) {
    const uni = uniById.get(universityId);
    const universityName = uni?.name ?? group[0]?.universityName ?? "University";
    const funderIds = Array.from(new Set(group.map((r) => r.funderId).filter(Boolean)));
    const batchRows: any[] = [];
    let sourceRow = 0;

    for (const row of group) {
      const student = studentById.get(row.studentId!) ?? {};
      for (const [category, amount] of Object.entries(row.categories)) {
        if (!amount || amount <= 0) continue;
        const payCategory = PAY_CATEGORY[category] ?? "other";
        const reference = `BUR-${(row.studentNumber ?? student.student_number ?? row.studentId ?? "").toString().slice(-10)}-${period.slice(0, 7)}`;
        sourceRow += 1;
        batchRows.push({
          sourceRow,
          recordAction: "add",
          studentNumber: row.studentNumber ?? student.student_number ?? null,
          idNumber: student.id_number ?? null,
          fullName: row.studentName,
          mobileNumber: student.phone ?? null,
          email: student.email ?? null,
          funderCode: (row.funderName ?? "FUNDER").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 8) || "FUNDER",
          universityCode: uni?.short_code ?? null,
          category: payCategory,
          amount,
          startDate: period,
          recurring: true,
          beneficiaryName:
            payCategory === "accommodation" ? row.residenceName ?? "Approved accommodation provider"
            : payCategory === "tuition" ? universityName
            : null,
          studentBankStatus: "pending",
          invoiceReference: payCategory === "tuition" ? reference : null,
          academicTerm: `${row.academicYear} — ${period.slice(0, 7)}`,
          funderApprovalRequired: false,
          funderApprovalStatus: "approved",
          sponsorReference: `${reference}-${payCategory.toUpperCase()}`,
          paymentPurpose: `${row.funderName ?? "Bursary"} confirmed ${category.replace(/_/g, " ")} — ${period.slice(0, 7)}`,
        });
      }
    }

    result.lines += batchRows.length;
    try {
      const batch = await openMonthlyBatch(ctx, {
        universityId,
        periodMonth: period,
        funderId: funderIds.length === 1 ? (funderIds[0] as string) : null,
      });
      const upload = await uploadBatchRows(ctx, { batchId: batch.id, rows: batchRows });
      result.accepted += upload.accepted;
      result.duplicates += upload.duplicates;
      result.rejected += upload.rejected;
      const ref = await db.from("pay_batches").select("reference").eq("id", batch.id).maybeSingle();
      result.batches.push({
        universityName,
        reference: ref.data?.reference ?? null,
        accepted: upload.accepted,
        duplicates: upload.duplicates,
        rejected: upload.rejected,
      });
    } catch (error: any) {
      result.batches.push({
        universityName,
        reference: null,
        accepted: 0,
        duplicates: 0,
        rejected: batchRows.length,
        error: error?.message ?? "That university's funding batch could not be updated.",
      });
    }
  }

  return result;
}
