/**
 * Staff portal — a university staff member reviews and approves the funded
 * students in their institution's monthly funding batch.
 *
 * Everything here runs as the signed-in staff member, so row-level security
 * scopes each read and write to the institutions they are assigned to.
 */

type Ctx = { supabase: any; userId: string; claims?: { email?: string } | null };

const monthLabel = (period: string) =>
  new Date(`${period}T00:00:00Z`).toLocaleDateString("en-ZA", { month: "long", year: "numeric", timeZone: "UTC" });

const num = (v: any) => Number(v ?? 0);

export type StaffQueueBatch = {
  id: string;
  reference: string;
  universityName: string;
  funderName: string | null;
  periodMonth: string;
  periodLabel: string;
  status: string;
  students: number;
  lines: number;
  invalidLines: number;
  approvedLines: number;
  totalAmount: number;
  awaitingDecision: boolean;
  canSubmit: boolean;
};

/** Every funding batch the signed-in staff member may act on. */
export async function listStaffQueue(ctx: Ctx): Promise<StaffQueueBatch[]> {
  const { data, error } = await ctx.supabase
    .from("pay_batches")
    .select(
      "id, reference, period_month, status, universities(name), funders(name), pay_batch_items(student_number, full_name, amount, approved_amount, status)",
    )
    .order("period_month", { ascending: false });
  if (error) throw new Error(error.message);

  return (data ?? []).map((b: any) => {
    const items: any[] = b.pay_batch_items ?? [];
    const students = new Set(items.map((i) => i.student_number ?? i.full_name ?? "")).size;
    const live = items.filter((i) => i.status !== "rejected");
    return {
      id: b.id,
      reference: b.reference,
      universityName: b.universities?.name ?? "—",
      funderName: b.funders?.name ?? null,
      periodMonth: b.period_month,
      periodLabel: monthLabel(b.period_month),
      status: b.status,
      students,
      lines: items.length,
      invalidLines: items.filter((i) => i.status === "invalid").length,
      approvedLines: items.filter((i) => i.status === "approved").length,
      totalAmount: live.reduce((t, i) => t + num(i.approved_amount ?? i.amount), 0),
      awaitingDecision: b.status === "awaiting_university_approval",
      canSubmit: ["draft", "changes_uploaded", "validated", "rejected"].includes(b.status),
    } satisfies StaffQueueBatch;
  });
}

export type StaffStudentLine = {
  id: string;
  category: string;
  amount: number;
  status: string;
  bankStatus: string | null;
  beneficiary: string | null;
  paymentPurpose: string | null;
  issues: string[];
};

export type StaffStudent = {
  key: string;
  studentNumber: string | null;
  name: string;
  funderName: string | null;
  total: number;
  lines: StaffStudentLine[];
  decided: "approved" | "rejected" | "pending" | "mixed";
  blocked: boolean;
};

export type StaffBatchDetail = {
  id: string;
  reference: string;
  universityName: string;
  funderName: string | null;
  periodLabel: string;
  status: string;
  awaitingDecision: boolean;
  canSubmit: boolean;
  preparedByMe: boolean;
  students: StaffStudent[];
  totals: { students: number; lines: number; approved: number; rejected: number; amount: number };
};

export async function getStaffBatch(ctx: Ctx, batchId: string): Promise<StaffBatchDetail> {
  const { data: batch, error } = await ctx.supabase
    .from("pay_batches")
    .select("*, universities(name), funders(name)")
    .eq("id", batchId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!batch) throw new Error("That funding batch could not be found, or it is not one of your institutions.");

  const { data: items, error: itemErr } = await ctx.supabase
    .from("pay_batch_items")
    .select("*, funders(name)")
    .eq("batch_id", batchId)
    .order("full_name", { ascending: true });
  if (itemErr) throw new Error(itemErr.message);

  const byStudent = new Map<string, StaffStudent>();
  for (const row of (items ?? []) as any[]) {
    const key = (row.student_number ?? row.id_number ?? row.full_name ?? row.id) as string;
    let student = byStudent.get(key);
    if (!student) {
      student = {
        key,
        studentNumber: row.student_number ?? null,
        name: row.full_name ?? "Unnamed student",
        funderName: row.funders?.name ?? null,
        total: 0,
        lines: [],
        decided: "pending",
        blocked: false,
      };
      byStudent.set(key, student);
    }
    const issues = Array.isArray(row.validation_errors)
      ? (row.validation_errors as any[]).map((e) => (typeof e === "string" ? e : (e?.message ?? JSON.stringify(e))))
      : [];
    student.lines.push({
      id: row.id,
      category: row.category,
      amount: num(row.approved_amount ?? row.amount),
      status: row.status,
      bankStatus: row.student_bank_status ?? null,
      beneficiary: row.beneficiary_name ?? null,
      paymentPurpose: row.payment_purpose ?? null,
      issues,
    });
    if (row.status !== "rejected") student.total += num(row.approved_amount ?? row.amount);
    if (row.status === "invalid") student.blocked = true;
  }

  const students = [...byStudent.values()].map((s) => {
    const statuses = new Set(s.lines.map((l) => l.status));
    const decided: StaffStudent["decided"] =
      statuses.size === 1 && statuses.has("approved")
        ? "approved"
        : statuses.size === 1 && statuses.has("rejected")
          ? "rejected"
          : statuses.has("approved") || statuses.has("rejected")
            ? "mixed"
            : "pending";
    return { ...s, decided };
  });

  const allLines = students.flatMap((s) => s.lines);
  return {
    id: batch.id,
    reference: batch.reference,
    universityName: batch.universities?.name ?? "—",
    funderName: batch.funders?.name ?? null,
    periodLabel: monthLabel(batch.period_month),
    status: batch.status,
    awaitingDecision: batch.status === "awaiting_university_approval",
    canSubmit: ["draft", "changes_uploaded", "validated", "rejected"].includes(batch.status),
    preparedByMe: batch.prepared_by === ctx.userId || batch.submitted_by === ctx.userId,
    students,
    totals: {
      students: students.length,
      lines: allLines.length,
      approved: allLines.filter((l) => l.status === "approved").length,
      rejected: allLines.filter((l) => l.status === "rejected").length,
      amount: allLines.filter((l) => l.status !== "rejected").reduce((t, l) => t + l.amount, 0),
    },
  };
}

const DECIDABLE = ["draft", "changes_uploaded", "validated", "under_review", "awaiting_university_approval"];

/**
 * Approve or exclude individual funded students inside a batch. Money only
 * moves for lines left approved when the whole batch is approved.
 */
export async function decideStaffLines(
  ctx: Ctx,
  input: { batchId: string; itemIds: string[]; decision: "approve" | "reject" },
) {
  if (!input.itemIds.length) throw new Error("Select at least one student first.");

  const { data: batch, error } = await ctx.supabase
    .from("pay_batches")
    .select("id, status")
    .eq("id", input.batchId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!batch) throw new Error("That funding batch could not be found, or it is not one of your institutions.");
  if (!DECIDABLE.includes(batch.status))
    throw new Error("This batch has already been approved and loaded, so its students can no longer be changed.");

  const { data: rows, error: readErr } = await ctx.supabase
    .from("pay_batch_items")
    .select("id, status")
    .eq("batch_id", input.batchId)
    .in("id", input.itemIds);
  if (readErr) throw new Error(readErr.message);

  const invalid = (rows ?? []).filter((r: any) => r.status === "invalid");
  if (input.decision === "approve" && invalid.length)
    throw new Error(`${invalid.length} selected line(s) still have errors and cannot be approved. Exclude them instead.`);

  const { error: updErr } = await ctx.supabase
    .from("pay_batch_items")
    .update({ status: input.decision === "approve" ? "approved" : "rejected" })
    .eq("batch_id", input.batchId)
    .in("id", input.itemIds);
  if (updErr) throw new Error(updErr.message);

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await (supabaseAdmin as any).from("pay_batch_events").insert({
    batch_id: input.batchId,
    actor_id: ctx.userId,
    action: input.decision === "approve" ? "students_approved" : "students_excluded",
    detail: { lines: input.itemIds.length },
  });

  return { ok: true, updated: input.itemIds.length };
}
