/**
 * Grow-Link Pay — monthly funding batches.
 *
 * A batch is one university's funding for one month. The first month carries
 * the whole register; every month after that the university uploads only
 * changes and the platform carries the recurring lines forward. Nothing
 * reaches a student until a University Approver — never the person who
 * prepared it — approves the complete batch.
 */
import {
  validateRows,
  type BatchRowInput,
  type CleanRow,
  type RowError,
} from "@/lib/pay-batch-validation";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

type Ctx = Pick<AuthenticatedSessionContext, "supabase" | "userId"> & {
  claims?: AuthenticatedSessionContext["claims"] | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const monthStart = (value: string) => {
  const d = new Date(`${value.length === 7 ? `${value}-01` : value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new Error("That month is not a valid date.");
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
};

const prevMonth = (period: string) => {
  const d = new Date(`${period}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
};

const monthLabel = (period: string) =>
  new Date(`${period}T00:00:00Z`).toLocaleDateString("en-ZA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

async function logEvent(
  db: SupabaseClient<Database>,
  batchId: string,
  actorId: string,
  action: string,
  detail: Json = {},
) {
  await db
    .from("pay_batch_events")
    .insert({ batch_id: batchId, actor_id: actorId, action, detail });
}

async function loadBatch(ctx: Ctx, batchId: string) {
  const { data, error } = await ctx.supabase
    .from("pay_batches")
    .select("*, universities(name, short_code), funders(name)")
    .eq("id", batchId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data)
    throw new Error("That funding batch could not be found, or you do not have access to it.");
  return data;
}

/* ------------------------------ Reading ---------------------------------- */

export type BatchSummary = {
  id: string;
  reference: string;
  title: string | null;
  universityId: string;
  universityName: string;
  funderName: string | null;
  periodMonth: string;
  periodLabel: string;
  status: string;
  isInitialRegister: boolean;
  preparedBy: string | null;
  submittedBy: string | null;
  lineCount: number;
  validCount: number;
  invalidCount: number;
  totalAmount: number;
  createdAt: string;
};

export async function listBatches(ctx: Ctx, universityId?: string | null): Promise<BatchSummary[]> {
  let q = ctx.supabase
    .from("pay_batches")
    .select(
      "*, universities(name), funders(name), pay_batch_items(amount, approved_amount, status)",
    )
    .order("period_month", { ascending: false });
  if (universityId) q = q.eq("university_id", universityId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);

  return (data ?? []).map((b) => {
    const items = b.pay_batch_items ?? [];
    return {
      id: b.id,
      reference: b.reference,
      title: b.title,
      universityId: b.university_id,
      universityName: b.universities?.name ?? "—",
      funderName: b.funders?.name ?? null,
      periodMonth: b.period_month,
      periodLabel: monthLabel(b.period_month),
      status: b.status,
      isInitialRegister: b.is_initial_register,
      preparedBy: b.prepared_by,
      submittedBy: b.submitted_by,
      lineCount: items.length,
      validCount: items.filter((i) => i.status !== "invalid").length,
      invalidCount: items.filter((i) => i.status === "invalid").length,
      totalAmount: items.reduce((t, i) => t + Number(i.approved_amount ?? i.amount ?? 0), 0),
      createdAt: b.created_at,
    } satisfies BatchSummary;
  });
}

export async function getBatchDetail(ctx: Ctx, batchId: string) {
  const batch = await loadBatch(ctx, batchId);
  const [items, errors, events] = await Promise.all([
    ctx.supabase
      .from("pay_batch_items")
      .select("*")
      .eq("batch_id", batchId)
      .order("source_row", { ascending: true }),
    ctx.supabase
      .from("pay_upload_errors")
      .select("*")
      .eq("batch_id", batchId)
      .order("row_number", { ascending: true }),
    ctx.supabase
      .from("pay_batch_events")
      .select("*")
      .eq("batch_id", batchId)
      .order("created_at", { ascending: false }),
  ]);
  if (items.error) throw new Error(items.error.message);

  return {
    batch: {
      id: batch.id,
      reference: batch.reference,
      title: batch.title,
      universityId: batch.university_id,
      universityName: batch.universities?.name ?? "—",
      funderName: batch.funders?.name ?? null,
      periodMonth: batch.period_month,
      periodLabel: monthLabel(batch.period_month),
      status: batch.status,
      isInitialRegister: batch.is_initial_register,
      preparedBy: batch.prepared_by,
      submittedBy: batch.submitted_by,
      approvedBy: batch.approved_by,
      approvedAt: batch.approved_at,
      decisionReason: batch.decision_reason,
      notes: batch.notes,
    },
    items: items.data ?? [],
    errors: errors.data ?? [],
    events: events.data ?? [],
  };
}

/* ------------------------------ Creating --------------------------------- */

/**
 * Open the batch for a university and month. Where an approved batch exists
 * for the previous month, its recurring lines are carried forward so the
 * university only has to upload what changed.
 */
export async function openMonthlyBatch(
  ctx: Ctx,
  input: {
    universityId: string;
    periodMonth: string;
    funderId?: string | null;
    title?: string | null;
  },
) {
  const period = monthStart(input.periodMonth);

  const EDITABLE = ["draft", "changes_uploaded", "validated", "rejected", "under_review"];

  const existingRows = await ctx.supabase
    .from("pay_batches")
    .select("id, status, reference")
    .eq("university_id", input.universityId)
    .eq("period_month", period)
    .order("created_at", { ascending: false });
  if (existingRows.error) throw new Error(existingRows.error.message);
  const batches = (existingRows.data ?? []) as { id: string; status: string; reference: string }[];
  const editable = batches.find((b) => EDITABLE.includes(b.status));
  if (editable) return { id: editable.id, created: false, carriedForward: 0 };
  if (batches.length) {
    throw new Error(
      `The ${monthLabel(period)} batch for this institution has already been ${batches[0]!.status.replace(/_/g, " ")}, so no new lines can be added to it. Reopen that batch or choose another month.`,
    );
  }

  const db = await admin();
  const uni = await db
    .from("universities")
    .select("short_code, name")
    .eq("id", input.universityId)
    .maybeSingle();
  const code =
    (uni.data?.short_code ?? "UNI")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 6) || "UNI";
  const reference = `GLB-${code}-${period.slice(0, 7).replace("-", "")}`;

  const priorRows = await db
    .from("pay_batches")
    .select("id, status")
    .eq("university_id", input.universityId)
    .eq("period_month", prevMonth(period))
    .order("created_at", { ascending: false })
    .limit(1);
  const prior = { data: (priorRows.data ?? [])[0] ?? null };
  const priorApproved =
    prior.data &&
    [
      "university_approved",
      "funding_loaded",
      "awaiting_student_release",
      "paid",
      "reconciled",
    ].includes(prior.data.status);

  const created = await ctx.supabase
    .from("pay_batches")
    .insert({
      reference,
      title: input.title ?? `${uni.data?.name ?? "University"} — ${monthLabel(period)}`,
      university_id: input.universityId,
      funder_id: input.funderId ?? null,
      period_month: period,
      status: "draft",
      is_initial_register: !priorApproved,
      prepared_by: ctx.userId,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (created.error) throw new Error(created.error.message);
  const batchId = created.data.id as string;

  let carriedForward = 0;
  if (priorApproved) {
    const src = await db
      .from("pay_batch_items")
      .select("*")
      .eq("batch_id", prior.data.id)
      .eq("recurring", true)
      .in("status", ["approved", "loaded", "valid"])
      .not("record_action", "in", "(terminate,suspend)");
    const rows = (src.data ?? []).filter((r) => !r.end_date || r.end_date >= period);
    if (rows.length) {
      const carry = rows.map((r, i) => ({
        batch_id: batchId,
        source_row: i + 1,
        record_action: "add",
        student_id: r.student_id,
        student_number: r.student_number,
        id_number: r.id_number,
        full_name: r.full_name,
        mobile_number: r.mobile_number,
        email: r.email,
        funder_id: r.funder_id,
        funder_code: r.funder_code,
        university_code: r.university_code,
        programme_code: r.programme_code,
        category: r.category,
        amount: r.amount,
        approved_amount: r.approved_amount,
        period_month: period,
        start_date: r.start_date,
        end_date: r.end_date,
        recurring: true,
        beneficiary_code: r.beneficiary_code,
        beneficiary_name: r.beneficiary_name,
        merchant_id: r.merchant_id,
        accommodation_id: r.accommodation_id,
        student_bank_status: r.student_bank_status,
        invoice_reference: r.invoice_reference,
        academic_term: r.academic_term,
        funder_approval_required: r.funder_approval_required,
        funder_approval_status: r.funder_approval_status,
        sponsor_reference: r.sponsor_reference,
        supporting_document_reference: r.supporting_document_reference,
        payment_purpose: r.payment_purpose,
        carried_forward: true,
        status: "valid",
        created_by: ctx.userId,
      }));
      const ins = await db.from("pay_batch_items").insert(carry);
      if (ins.error) throw new Error(ins.error.message);
      carriedForward = carry.length;
    }
  }

  await logEvent(await admin(), batchId, ctx.userId, "batch_opened", {
    period,
    carriedForward,
    initialRegister: !priorApproved,
  });

  return { id: batchId, created: true, carriedForward };
}

/* ----------------------------- Uploading --------------------------------- */

export type UploadResult = {
  accepted: number;
  rejected: number;
  duplicates: number;
  errors: RowError[];
};

/** Records the upload already resolved on Grow-Link, keyed by spreadsheet row. */
export type RowLinks = Record<
  number,
  { studentId?: string | null; merchantId?: string | null; accommodationId?: string | null }
>;

/** Load a register or a set of changes into an open batch. */
export async function uploadBatchRows(
  ctx: Ctx,
  input: { batchId: string; rows: BatchRowInput[]; links?: RowLinks },
): Promise<UploadResult> {
  const batch = await loadBatch(ctx, input.batchId);
  if (
    !["draft", "changes_uploaded", "validated", "rejected", "under_review"].includes(batch.status)
  )
    throw new Error(
      "This batch is locked. Only a batch that has not been submitted can take new lines.",
    );

  const { clean, errors } = validateRows(input.rows);
  const db = await admin();

  // Duplicate control against everything already loaded for this period.
  const existing = await db
    .from("pay_batch_items")
    .select(
      "id, batch_id, funder_code, student_number, id_number, full_name, category, sponsor_reference",
    )
    .eq("period_month", batch.period_month)
    .neq("status", "invalid");
  type DuplicateKeyRow = {
    funder_code?: string | null;
    funderCode?: string | null;
    student_number?: string | null;
    studentNumber?: string | null;
    id_number?: string | null;
    idNumber?: string | null;
    full_name?: string | null;
    fullName?: string | null;
    category: string;
    sponsor_reference?: string | null;
    sponsorReference?: string | null;
  };
  const key = (r: DuplicateKeyRow) =>
    [
      (r.funder_code ?? r.funderCode ?? "-").toLowerCase(),
      (
        r.student_number ??
        r.studentNumber ??
        r.id_number ??
        r.idNumber ??
        r.full_name ??
        r.fullName ??
        ""
      ).toLowerCase(),
      r.category,
      (r.sponsor_reference ?? r.sponsorReference ?? "").toLowerCase(),
    ].join("|");
  const known = new Map<string, string>();
  (existing.data ?? []).forEach((r) => known.set(key(r), r.id));

  const insertable: CleanRow[] = [];
  const replaceIds: (string | null)[] = [];
  let duplicates = 0;

  for (const row of clean) {
    const match = known.get(key(row));
    if (match && row.recordAction === "add") {
      duplicates++;
      errors.push({
        row: row.sourceRow,
        field: "Duplicate",
        reason:
          "This funder, student, category, period and sponsor reference is already funded for this month.",
        correction: "Use Amend to change the existing line, or remove this row.",
      });
      continue;
    }
    insertable.push(row);
    replaceIds.push(match ?? null);
  }

  // Match students already on the platform so allocations can be linked later.
  const numbers = insertable.map((r) => r.studentNumber).filter(Boolean) as string[];
  const ids = insertable.map((r) => r.idNumber).filter(Boolean) as string[];
  const studentMap = new Map<string, string>();
  if (numbers.length || ids.length) {
    const found = await db
      .from("students")
      .select("id, student_number, id_number")
      .or(
        [
          numbers.length ? `student_number.in.(${numbers.map((n) => `"${n}"`).join(",")})` : "",
          ids.length ? `id_number.in.(${ids.map((n) => `"${n}"`).join(",")})` : "",
        ]
          .filter(Boolean)
          .join(","),
      );
    (found.data ?? []).forEach((s) => {
      if (s.student_number) studentMap.set(`n:${s.student_number}`, s.id);
      if (s.id_number) studentMap.set(`i:${s.id_number}`, s.id);
    });
  }

  const funderCodes = [...new Set(insertable.map((r) => r.funderCode).filter(Boolean))] as string[];
  const funderMap = new Map<string, string>();
  if (funderCodes.length) {
    const f = await db.from("funders").select("id, name").in("name", funderCodes);
    (f.data ?? []).forEach((r) => funderMap.set(r.name.toLowerCase(), r.id));
  }

  // Residences and their payment merchants, so accommodation lines carry the
  // beneficiary Grow-Link will actually pay.
  const [merchantRows, accommodationRows] = await Promise.all([
    db.from("pay_merchants").select("id, merchant_code, name, accommodation_id"),
    db.from("accommodations").select("id, name"),
  ]);
  const lower = (v: unknown) => (v == null ? "" : String(v).toLowerCase().trim());
  const merchantByCode = new Map<string, NonNullable<typeof merchantRows.data>[number]>();
  const merchantByAccommodation = new Map<string, NonNullable<typeof merchantRows.data>[number]>();
  const merchantByName = new Map<string, NonNullable<typeof merchantRows.data>[number]>();
  (merchantRows.data ?? []).forEach((m) => {
    if (m.merchant_code) merchantByCode.set(lower(m.merchant_code), m);
    if (m.accommodation_id) merchantByAccommodation.set(m.accommodation_id, m);
    if (m.name) merchantByName.set(lower(m.name), m);
  });
  const accommodationByName = new Map<string, NonNullable<typeof accommodationRows.data>[number]>();
  (accommodationRows.data ?? []).forEach((a) => accommodationByName.set(lower(a.name), a));

  const links = input.links ?? {};

  let accepted = 0;
  for (let i = 0; i < insertable.length; i++) {
    const row = insertable[i]!;
    const replaceId = replaceIds[i];
    const link = links[row.sourceRow] ?? {};
    const accommodation = accommodationByName.get(lower(row.beneficiaryName)) ?? null;
    const accommodationId = link.accommodationId ?? accommodation?.id ?? null;
    const merchant =
      merchantByCode.get(lower(row.beneficiaryCode)) ??
      (accommodationId ? merchantByAccommodation.get(accommodationId) : null) ??
      merchantByName.get(lower(row.beneficiaryName)) ??
      null;
    const payload = {
      batch_id: input.batchId,
      source_row: row.sourceRow,
      record_action: row.recordAction,
      merchant_id: link.merchantId ?? merchant?.id ?? null,
      accommodation_id: accommodationId ?? merchant?.accommodation_id ?? null,
      student_id:
        link.studentId ??
        (row.studentNumber ? studentMap.get(`n:${row.studentNumber}`) : null) ??
        (row.idNumber ? studentMap.get(`i:${row.idNumber}`) : null) ??
        null,
      student_number: row.studentNumber,
      id_number: row.idNumber,
      full_name: row.fullName,
      mobile_number: row.mobileNumber,
      email: row.email,
      funder_id: row.funderCode
        ? (funderMap.get(row.funderCode.toLowerCase()) ?? batch.funder_id)
        : batch.funder_id,
      funder_code: row.funderCode,
      university_code: row.universityCode,
      programme_code: row.programmeCode,
      category: row.category,
      amount: row.amount,
      approved_amount: row.approvedAmount,
      period_month: batch.period_month,
      start_date: row.startDate,
      end_date: row.endDate,
      recurring: row.recurring,
      beneficiary_code: row.beneficiaryCode,
      beneficiary_name: row.beneficiaryName,
      student_bank_status: row.studentBankStatus,
      invoice_reference: row.invoiceReference,
      academic_term: row.academicTerm,
      funder_approval_required: row.funderApprovalRequired,
      funder_approval_status: row.funderApprovalStatus,
      sponsor_reference: row.sponsorReference,
      amendment_reason: row.amendmentReason,
      effective_date: row.effectiveDate,
      supporting_document_reference: row.supportingDocumentReference,
      payment_purpose: row.paymentPurpose,
      carried_forward: false,
      status:
        row.recordAction === "terminate"
          ? "terminated"
          : row.recordAction === "suspend"
            ? "suspended"
            : "valid",
      created_by: ctx.userId,
    };

    const res = replaceId
      ? await db.from("pay_batch_items").update(payload).eq("id", replaceId)
      : await db.from("pay_batch_items").insert(payload);
    if (res.error) {
      errors.push({
        row: row.sourceRow,
        field: "Record",
        reason: res.error.message,
        correction: "Correct the line and upload it again.",
      });
      continue;
    }
    accepted++;
  }

  await db.from("pay_upload_errors").delete().eq("batch_id", input.batchId);
  if (errors.length) {
    await db.from("pay_upload_errors").insert(
      errors.map((e) => ({
        batch_id: input.batchId,
        row_number: e.row,
        field: e.field,
        reason: e.reason,
        correction: e.correction,
      })),
    );
  }

  await ctx.supabase
    .from("pay_batches")
    .update({ status: errors.length ? "changes_uploaded" : "validated" })
    .eq("id", input.batchId);

  await logEvent(db, input.batchId, ctx.userId, "rows_uploaded", {
    accepted,
    rejected: errors.length,
    duplicates,
  });

  return { accepted, rejected: errors.length, duplicates, errors };
}

/** Add one funded student by hand. */
export async function addBatchRow(ctx: Ctx, input: { batchId: string; row: BatchRowInput }) {
  const result = await uploadBatchRows(ctx, { batchId: input.batchId, rows: [input.row] });
  if (result.accepted === 0)
    throw new Error(result.errors[0]?.reason ?? "That line could not be added.");
  return result;
}

export async function removeBatchRow(ctx: Ctx, input: { batchId: string; itemId: string }) {
  const batch = await loadBatch(ctx, input.batchId);
  if (!["draft", "changes_uploaded", "validated", "rejected"].includes(batch.status))
    throw new Error("This batch is locked and lines can no longer be removed.");
  const { error } = await ctx.supabase
    .from("pay_batch_items")
    .delete()
    .eq("id", input.itemId)
    .eq("batch_id", input.batchId);
  if (error) throw new Error(error.message);
  await logEvent(await admin(), input.batchId, ctx.userId, "row_removed", { itemId: input.itemId });
  return { ok: true };
}

/* ---------------------------- Approval flow ------------------------------- */

export async function submitBatchForApproval(ctx: Ctx, batchId: string) {
  const batch = await loadBatch(ctx, batchId);
  if (!["validated", "changes_uploaded", "draft", "rejected"].includes(batch.status))
    throw new Error("This batch has already been submitted.");

  const db = await admin();
  const items = await db.from("pay_batch_items").select("id, status").eq("batch_id", batchId);
  const rows = items.data ?? [];
  if (!rows.length) throw new Error("There are no funded students in this batch yet.");
  const invalid = rows.filter((r) => r.status === "invalid").length;
  if (invalid) throw new Error(`${invalid} line(s) still have errors. Fix them before submitting.`);

  const { error } = await ctx.supabase
    .from("pay_batches")
    .update({
      status: "awaiting_university_approval",
      submitted_by: ctx.userId,
      submitted_at: new Date().toISOString(),
    })
    .eq("id", batchId);
  if (error) throw new Error(error.message);

  await logEvent(db, batchId, ctx.userId, "submitted_for_approval", { lines: rows.length });
  return { ok: true, lines: rows.length };
}

/** The University Approver approves or rejects the complete monthly batch. */
export async function decideBatch(
  ctx: Ctx,
  input: { batchId: string; decision: "approve" | "reject"; reason?: string | null },
) {
  const batch = await loadBatch(ctx, input.batchId);
  if (batch.status !== "awaiting_university_approval")
    throw new Error("This batch is not awaiting approval.");
  if (input.decision === "reject" && (input.reason ?? "").trim().length < 10)
    throw new Error("Give a written reason of at least 10 characters when rejecting a batch.");
  if (batch.prepared_by === ctx.userId || batch.submitted_by === ctx.userId) {
    const { data: admin1 } = await ctx.supabase.rpc("is_portfolio_admin");
    if (admin1 !== true) throw new Error("You cannot approve a batch you prepared or submitted.");
  }

  const now = new Date().toISOString();
  const update =
    input.decision === "approve"
      ? {
          status: "university_approved",
          approved_by: ctx.userId,
          approved_at: now,
          decision_reason: input.reason ?? null,
        }
      : {
          status: "rejected",
          rejected_by: ctx.userId,
          rejected_at: now,
          decision_reason: input.reason ?? null,
        };

  const { error } = await ctx.supabase.from("pay_batches").update(update).eq("id", input.batchId);
  if (error) throw new Error(error.message);

  const db = await admin();
  if (input.decision === "approve") {
    await db
      .from("pay_batch_items")
      .update({ status: "approved" })
      .eq("batch_id", input.batchId)
      .in("status", ["valid", "pending"]);
  }

  await logEvent(
    db,
    input.batchId,
    ctx.userId,
    input.decision === "approve" ? "batch_approved" : "batch_rejected",
    {
      reason: input.reason ?? null,
    },
  );

  return { ok: true, status: update.status };
}

/* ------------------- Category acceptance & load readiness ----------------- */

/** Batch upload category -> student-account funding category. */
const ALLOCATION_CATEGORY: Record<string, string> = {
  accommodation: "accommodation",
  living: "living_allowance",
  living_allowance: "living_allowance",
  transport: "transport",
  tuition: "tuition",
  books: "books",
  meals: "meals",
  data: "data",
  stipend: "stipend",
  emergency: "emergency",
  other: "other",
};

/** Categories student accounts (pay_allocations) accept. */
const ACCEPTED_ALLOCATION_CATEGORIES = new Set([
  "accommodation",
  "meals",
  "transport",
  "books",
  "data",
  "stipend",
  "emergency",
  "living_allowance",
  "tuition",
  "other",
]);

export type BatchLoadCheck = {
  total: number;
  ready: number;
  blocked: number;
  categories: Array<{ category: string; mapsTo: string | null; count: number; accepted: boolean }>;
  problems: Array<{ itemId: string; name: string; category: string; reason: string }>;
};

/**
 * Pre-flight: confirm every approved line maps to a funding category student
 * accounts accept and is matched to a student, before any money is loaded.
 */
export async function checkBatchLoadReadiness(ctx: Ctx, batchId: string): Promise<BatchLoadCheck> {
  await loadBatch(ctx, batchId);
  const db = await admin();
  const { data } = await db
    .from("pay_batch_items")
    .select("id, full_name, category, student_id, amount, approved_amount")
    .eq("batch_id", batchId)
    .eq("status", "approved");
  const rows = data ?? [];

  const counts = new Map<string, number>();
  const problems: BatchLoadCheck["problems"] = [];

  for (const row of rows) {
    const mapped = ALLOCATION_CATEGORY[row.category] ?? null;
    counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
    if (!mapped || !ACCEPTED_ALLOCATION_CATEGORIES.has(mapped)) {
      problems.push({
        itemId: row.id,
        name: row.full_name,
        category: row.category,
        reason: `Student accounts do not accept "${row.category}" funding yet, so this line cannot be loaded.`,
      });
      continue;
    }
    if (!row.student_id) {
      problems.push({
        itemId: row.id,
        name: row.full_name,
        category: row.category,
        reason: "This line is not linked to a student record.",
      });
      continue;
    }
    if (!(Number(row.approved_amount ?? row.amount) > 0)) {
      problems.push({
        itemId: row.id,
        name: row.full_name,
        category: row.category,
        reason: "The approved amount is zero.",
      });
    }
  }

  const categories = [...counts.entries()].map(([category, count]) => {
    const mapsTo = ALLOCATION_CATEGORY[category] ?? null;
    return {
      category,
      mapsTo,
      count,
      accepted: !!mapsTo && ACCEPTED_ALLOCATION_CATEGORIES.has(mapsTo),
    };
  });

  return {
    total: rows.length,
    ready: rows.length - problems.length,
    blocked: problems.length,
    categories,
    problems,
  };
}

async function notifyUsers(
  db: SupabaseClient<Database>,
  userIds: string[],
  payload: { title: string; body: string; event_type: string; link: string },
) {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (!unique.length) return;
  await db.from("notifications").insert(
    unique.map((user_id) => ({
      user_id,
      title: payload.title,
      body: payload.body,
      category: "payment",
      event_type: payload.event_type,
      link: payload.link,
    })),
  );
}

/**
 * Load the approved batch into student accounts by funding category. Every line
 * is checked against the accepted funding categories first, and both students
 * and funders are told line by line what was funded and what was skipped.
 */
export async function loadApprovedBatch(ctx: Ctx, batchId: string) {
  // Loading money into student wallets is a Grow-Link Pay operator action only.
  const op = await ctx.supabase.rpc("is_pay_operator");
  if (!op.data) throw new Error("Only Grow-Link Pay operators can load approved funding.");
  const batch = await loadBatch(ctx, batchId);
  if (batch.status !== "university_approved")
    throw new Error("Only a university-approved batch can be loaded into student accounts.");

  const check = await checkBatchLoadReadiness(ctx, batchId);
  const categoryBlocked = check.categories.filter((c) => !c.accepted);
  if (categoryBlocked.length) {
    throw new Error(
      `This batch cannot be loaded yet: ${categoryBlocked
        .map((c) => `${c.count} "${c.category}" line(s)`)
        .join(
          ", ",
        )} use a funding category student accounts do not accept. Correct those lines first.`,
    );
  }

  const db = await admin();
  const items = await db
    .from("pay_batch_items")
    .select("*")
    .eq("batch_id", batchId)
    .eq("status", "approved");
  const rows = items.data ?? [];

  let loaded = 0;
  const unmatched: string[] = [];
  const failures: Array<{
    name: string;
    category: string;
    reason: string;
    funderId: string | null;
  }> = [];
  const successes: Array<{
    name: string;
    category: string;
    amount: number;
    funderId: string | null;
  }> = [];

  const fail = (row: (typeof rows)[number], reason: string) => {
    unmatched.push(`${row.full_name} (${reason})`);
    failures.push({
      name: row.full_name,
      category: row.category,
      reason,
      funderId: row.funder_id ?? null,
    });
  };

  const studentUserId = async (studentId: string) => {
    const student = await db.from("students").select("user_id").eq("id", studentId).maybeSingle();
    return student.data?.user_id ?? undefined;
  };

  for (const row of rows) {
    const category = ALLOCATION_CATEGORY[row.category];
    if (!row.student_id) {
      fail(row, "no student record is linked to this line");
      continue;
    }
    const wallet = await db
      .from("pay_wallets")
      .select("id")
      .eq("student_id", row.student_id)
      .maybeSingle();
    if (wallet.error) {
      fail(row, wallet.error.message);
      continue;
    }
    let walletId = wallet.data?.id;
    if (!walletId) {
      const created = await db
        .from("pay_wallets")
        .insert({ student_id: row.student_id, status: "active" })
        .select("id")
        .single();
      if (created.error) {
        fail(row, "a payment account could not be opened");
        continue;
      }
      walletId = created.data.id;
    }

    const amount = Number(row.approved_amount ?? row.amount);
    const alloc = await db.from("pay_allocations").insert({
      wallet_id: walletId,
      category,
      period_month: row.period_month,
      amount,
      status: "available",
      notes: row.payment_purpose,
      created_by: ctx.userId,
    });
    if (alloc.error) {
      fail(row, alloc.error.message);
      const uid = await studentUserId(row.student_id);
      if (uid) {
        await notifyUsers(db, [uid], {
          title: "A funding line could not be loaded",
          body: `Your ${row.category} funding for ${monthLabel(row.period_month)} could not be loaded. Your university has been notified and will correct it.`,
          event_type: "pay_funding_failed",
          link: "/portal/pay",
        });
      }
      continue;
    }

    await db.from("pay_batch_items").update({ status: "loaded" }).eq("id", row.id);
    loaded++;
    successes.push({
      name: row.full_name,
      category: row.category,
      amount,
      funderId: row.funder_id ?? null,
    });

    const uid = await studentUserId(row.student_id);
    if (uid) {
      await notifyUsers(db, [uid], {
        title: "Funding is available",
        body: `R ${amount.toLocaleString("en-ZA", { minimumFractionDigits: 2 })} for ${row.category} is now available in your Grow-Link Pay account for ${monthLabel(row.period_month)}.`,
        event_type: "pay_funding_loaded",
        link: "/portal/pay",
      });
    }
  }

  // Funder notifications: one per funder, listing what loaded and what skipped.
  const funderIds = [
    ...new Set(
      [...successes, ...failures].map((r) => r.funderId).filter((id): id is string => id !== null),
    ),
  ];
  if (funderIds.length) {
    const { data: funderRows } = await db
      .from("funders")
      .select("id, name, owner_user_id")
      .in("id", funderIds);
    for (const funder of funderRows ?? []) {
      if (!funder.owner_user_id) continue;
      const mine = failures.filter((f) => f.funderId === funder.id);
      const ok = successes.filter((s) => s.funderId === funder.id);
      const lines = mine
        .slice(0, 10)
        .map((f) => `${f.name} — ${f.category}: ${f.reason}`)
        .join("; ");
      await notifyUsers(db, [funder.owner_user_id], {
        title: mine.length ? "Some funding lines were skipped" : "Monthly funding loaded",
        body:
          `${batch.universities?.name ?? "A university"} loaded ${monthLabel(batch.period_month)}: ` +
          `${ok.length} line(s) funded (R ${ok.reduce((t, s) => t + s.amount, 0).toLocaleString("en-ZA", { minimumFractionDigits: 2 })})` +
          (mine.length
            ? `, ${mine.length} skipped — ${lines}${mine.length > 10 ? "…" : ""}.`
            : "."),
        event_type: mine.length ? "pay_funding_partial" : "pay_funding_loaded",
        link: "/admin/pay-batches",
      });
    }
  }

  await ctx.supabase
    .from("pay_batches")
    .update({ status: loaded ? "awaiting_student_release" : "funding_loaded" })
    .eq("id", batchId);

  await logEvent(db, batchId, ctx.userId, "funding_loaded", {
    loaded,
    unmatched: unmatched.length,
    failures,
  });

  return { loaded, unmatched, failures, check };
}
