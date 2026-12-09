/**
 * Staff portal — payments.
 *
 * After a month's funded students are approved, institution staff schedule the
 * payments (one line per student per funding category) and then record what the
 * bank actually paid, or why a payment failed.
 *
 * Access is scoped by reading the batches through the signed-in staff member's
 * own row-level security first; only payments inside those batches are shown or
 * changed.
 */
import { createPayoutsForBatch } from "@/lib/pay-payments.server";
import type { AuthenticatedSessionContext } from "@/lib/session-auth-middleware";
import type { Tables } from "@/integrations/supabase/types";

type Ctx = AuthenticatedSessionContext;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

const num = (v: unknown) => Number(v ?? 0) || 0;

const monthLabel = (period: string | null) =>
  period
    ? new Date(`${period}T00:00:00Z`).toLocaleDateString("en-ZA", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";

type StudentNameRow = Pick<Tables<"students">, "first_name" | "last_name" | "student_number">;

const studentName = (s: StudentNameRow | null) =>
  [s?.first_name, s?.last_name].filter(Boolean).join(" ") || s?.student_number || "Student";

/** Batches this staff member may act on — row-level security does the scoping. */
async function accessibleBatches(ctx: Ctx) {
  const { data, error } = await ctx.supabase
    .from("pay_batches")
    .select(
      "id, reference, period_month, status, university_id, funder_id, universities(name), funders(name)",
    )
    .order("period_month", { ascending: false })
    .limit(60);
  if (error) throw new Error(error.message);
  return data ?? [];
}

export type StaffPaymentBatch = {
  id: string;
  reference: string;
  periodMonth: string;
  periodLabel: string;
  universityName: string;
  funderName: string | null;
  status: string;
  canSchedule: boolean;
  scheduled: number;
};

export type StaffPaymentRow = {
  id: string;
  batchId: string | null;
  studentName: string;
  studentNumber: string | null;
  category: string;
  periodLabel: string;
  grossAmount: number;
  feeAmount: number;
  netAmount: number;
  status: string;
  settlementStatus: string;
  bankStatus: string | null;
  reference: string | null;
  scheduledFor: string | null;
  paidOn: string | null;
  note: string | null;
};

export type StaffPaymentsWorkspace = {
  batches: StaffPaymentBatch[];
  payments: StaffPaymentRow[];
  totals: {
    lines: number;
    scheduled: number;
    paid: number;
    failed: number;
    amount: number;
    paidAmount: number;
  };
};

const SCHEDULABLE = [
  "university_approved",
  "funding_loaded",
  "awaiting_student_release",
  "payment_processing",
];

export async function loadStaffPayments(
  ctx: Ctx,
  input: { batchId?: string | null },
): Promise<StaffPaymentsWorkspace> {
  const batches = await accessibleBatches(ctx);
  const ids = batches.map((b) => b.id);
  if (!ids.length) {
    return {
      batches: [],
      payments: [],
      totals: { lines: 0, scheduled: 0, paid: 0, failed: 0, amount: 0, paidAmount: 0 },
    };
  }

  const db = await admin();
  const wanted = input.batchId && ids.includes(input.batchId) ? [input.batchId] : ids;

  const { data: rows, error } = await db
    .from("pay_student_payouts")
    .select("*, students(first_name, last_name, student_number)")
    .in("batch_id", wanted)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(error.message);

  const payoutIds = (rows ?? []).map((r) => r.id);
  const scheduledFor = new Map<string, string>();
  const notes = new Map<string, string>();
  if (payoutIds.length) {
    const { data: events } = await db
      .from("pay_payout_events")
      .select("payout_id, action, detail, created_at")
      .in("payout_id", payoutIds)
      .in("action", ["scheduled", "staff_recorded_paid", "staff_recorded_failed"])
      .order("created_at", { ascending: true });
    for (const e of events ?? []) {
      if (e.detail == null) continue;
      if (typeof e.detail !== "string")
        throw new Error(`Unexpected payment event detail for payout ${e.payout_id}.`);
      if (e.action === "scheduled") scheduledFor.set(e.payout_id, e.detail);
      else if (e.detail) notes.set(e.payout_id, e.detail);
    }
  }

  const counts = new Map<string, number>();
  for (const r of rows ?? []) {
    if (!r.batch_id) continue;
    counts.set(r.batch_id, (counts.get(r.batch_id) ?? 0) + 1);
  }

  const payments: StaffPaymentRow[] = (rows ?? []).map((r) => ({
    id: r.id,
    batchId: r.batch_id,
    studentName: studentName(r.students),
    studentNumber: r.students?.student_number ?? null,
    category: r.category,
    periodLabel: monthLabel(r.period_month),
    grossAmount: num(r.gross_amount),
    feeAmount: num(r.fee_amount),
    netAmount: num(r.net_amount),
    status: r.status,
    settlementStatus: r.settlement_status,
    bankStatus: r.bank_status,
    reference: r.reference,
    scheduledFor: scheduledFor.get(r.id) || null,
    paidOn: r.settled_at ?? r.released_at ?? null,
    note: notes.get(r.id) ?? r.exception_reason ?? null,
  }));

  const totals = payments.reduce(
    (t, p) => {
      t.lines += 1;
      t.amount += p.netAmount;
      if (p.status === "paid") {
        t.paid += 1;
        t.paidAmount += p.netAmount;
      } else if (p.status === "failed" || p.status === "reversed" || p.status === "rejected")
        t.failed += 1;
      else if (p.scheduledFor) t.scheduled += 1;
      return t;
    },
    { lines: 0, scheduled: 0, paid: 0, failed: 0, amount: 0, paidAmount: 0 },
  );

  return {
    batches: batches.map((b) => ({
      id: b.id,
      reference: b.reference,
      periodMonth: b.period_month,
      periodLabel: monthLabel(b.period_month),
      universityName: b.universities?.name ?? "—",
      funderName: b.funders?.name ?? null,
      status: b.status,
      canSchedule: SCHEDULABLE.includes(b.status),
      scheduled: counts.get(b.id) ?? 0,
    })),
    payments,
    totals,
  };
}

async function assertBatchAccess(ctx: Ctx, batchId: string) {
  const { data, error } = await ctx.supabase
    .from("pay_batches")
    .select("id, status")
    .eq("id", batchId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data)
    throw new Error(
      "That funding month could not be found, or it is not one of your institutions.",
    );
  return data;
}

/**
 * Create the month's payment lines from an approved batch, and note the date
 * each one is planned to be paid.
 */
export async function scheduleStaffPayments(ctx: Ctx, input: { batchId: string; payOn: string }) {
  const batch = await assertBatchAccess(ctx, input.batchId);
  if (!SCHEDULABLE.includes(batch.status))
    throw new Error("This month has not been approved yet, so payments cannot be scheduled.");
  if (!input.payOn) throw new Error("Choose the date the payments should go out.");

  const { created } = await createPayoutsForBatch(ctx, input.batchId);

  const db = await admin();
  const { data: rows } = await db
    .from("pay_student_payouts")
    .select("id, status")
    .eq("batch_id", input.batchId)
    .in("status", ["awaiting_verification", "ready", "reserved", "on_hold"]);

  const ids = (rows ?? []).map((r) => r.id);
  let dated = 0;
  if (ids.length) {
    const { data: already } = await db
      .from("pay_payout_events")
      .select("payout_id")
      .in("payout_id", ids)
      .eq("action", "scheduled");
    const seen = new Set((already ?? []).map((r) => r.payout_id));
    const inserts = ids
      .filter((id: string) => !seen.has(id))
      .map((id: string) => ({
        payout_id: id,
        action: "scheduled",
        actor_id: ctx.userId,
        actor_email: ctx.claims?.email ?? null,
        detail: input.payOn,
      }));
    if (inserts.length) {
      const { error } = await db.from("pay_payout_events").insert(inserts);
      if (error) throw new Error(error.message);
      dated = inserts.length;
    }
  }

  return { created, scheduled: dated };
}

/** Record what the bank actually did with one student's payment. */
export async function recordStaffPayment(
  ctx: Ctx,
  input: {
    payoutId: string;
    outcome: "paid" | "failed";
    reference?: string | null;
    paidOn?: string | null;
    note?: string | null;
  },
) {
  const db = await admin();
  const { data: p } = await db
    .from("pay_student_payouts")
    .select("id, batch_id, status")
    .eq("id", input.payoutId)
    .maybeSingle();
  if (!p) throw new Error("That payment could not be found.");
  if (!p.batch_id) throw new Error("This payment is not linked to a funding month you can manage.");
  await assertBatchAccess(ctx, p.batch_id);
  if (p.status === "paid") throw new Error("This payment has already been recorded as paid.");

  const when = input.paidOn
    ? new Date(`${input.paidOn}T12:00:00Z`).toISOString()
    : new Date().toISOString();

  if (input.outcome === "paid") {
    if (!(input.reference ?? "").trim())
      throw new Error("Enter the bank reference for this payment.");
    const { error } = await db
      .from("pay_student_payouts")
      .update({
        status: "paid",
        settlement_status: "settled",
        reference: input.reference!.trim(),
        released_at: when,
        released_by: ctx.userId,
        settled_at: when,
        exception_reason: null,
      })
      .eq("id", input.payoutId);
    if (error) throw new Error(error.message);
  } else {
    if (!(input.note ?? "").trim()) throw new Error("Say why the payment did not go through.");
    const { error } = await db
      .from("pay_student_payouts")
      .update({
        status: "failed",
        settlement_status: "returned",
        exception_reason: input.note!.trim(),
      })
      .eq("id", input.payoutId);
    if (error) throw new Error(error.message);
  }

  await db.from("pay_payout_events").insert({
    payout_id: input.payoutId,
    action: input.outcome === "paid" ? "staff_recorded_paid" : "staff_recorded_failed",
    actor_id: ctx.userId,
    actor_email: ctx.claims?.email ?? null,
    detail: input.outcome === "paid" ? (input.note ?? null) : (input.note ?? null),
    reference: input.reference ?? null,
  });

  return { ok: true };
}
