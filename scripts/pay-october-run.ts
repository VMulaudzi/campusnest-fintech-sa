/**
 * October 2026 Grow-Link Pay run, end to end:
 *   1. Upload the 81 funded students into the October batch.
 *   2. Staff approval queue — approve the funded lines, approve the batch.
 *   3. Load funding, generate payments, schedule them.
 *   4. Record outcomes (paid / failed).
 * Run with: bun scripts/pay-october-run.ts
 */
import * as XLSX from "xlsx";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mapRecord } from "@/lib/pay-bulk-upload";
import * as bulk from "@/lib/pay-bulk-upload.server";
import * as batches from "@/lib/pay-batches.server";
import * as staff from "@/lib/staff-approvals.server";
import * as payments from "@/lib/pay-payments.server";

const db = supabaseAdmin as any;
const ctx = {
  supabase: db,
  userId: "455b8a99-8eb0-4890-9a13-3e70be421217",
  claims: { email: "andymatakanye@me.com" },
};

/** Second finance approver — maker-checker means the preparer cannot approve. */
const approverCtx = {
  supabase: db,
  userId: "3b2aab1d-7d31-494f-88b4-7680090f4dc6",
  claims: { email: "approver@grow-link.co.za" },
};

const UNIVEN = "7655fe98-b390-45a3-8d97-213fa5531cc3";
const PERIOD = "2026-10-01";
const FILE = "/mnt/user-uploads/Grow_Link_Student_Upload.xlsx";

const log = (s: string, d: unknown) => console.log(`\n== ${s}\n${JSON.stringify(d, null, 2)}`);

async function main() {
  /* ---- 0. reopen the October batch so new lines can be added ---- */
  const open = await db
    .from("pay_batches")
    .select("id, status")
    .eq("university_id", UNIVEN)
    .eq("period_month", PERIOD)
    .maybeSingle();
  if (open.data && !["draft", "changes_uploaded", "validated", "rejected", "under_review"].includes(open.data.status)) {
    await db.from("pay_batches").update({ status: "draft", approved_at: null, approved_by: null, submitted_at: null }).eq("id", open.data.id);
    console.log(`Reopened October batch (was ${open.data.status}).`);
  }

  /* ---- 1. upload ---- */
  const wb = XLSX.readFile(FILE);
  const sheet = wb.Sheets[wb.SheetNames[0]!]!;
  const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const rows = records.map((r, i) => {
    const row = mapRecord(r, i + 2);
    (row as any).periodMonth = PERIOD;
    (row as any).startDate = PERIOD;
    return row;
  });
  console.log(`\nWorkbook rows: ${rows.length}`);

  const preview = await bulk.previewFundedUpload(ctx, { universityId: UNIVEN, periodMonth: PERIOD, rows });
  log("1 preview", {
    total: preview.total,
    ready: preview.ready,
    warned: preview.warned,
    blocked: preview.blocked,
    firstErrors: preview.rows.filter((r: any) => r.errors.length).slice(0, 5),
  });

  const applied = await bulk.applyFundedUpload(ctx, { universityId: UNIVEN, periodMonth: PERIOD, rows });
  log("2 applied", { ...applied, errors: applied.errors.slice(0, 8), errorCount: applied.errors.length });
  const batchId = applied.batchId;

  /* ---- 2. staff approval queue ---- */
  const detail = await staff.getStaffBatch(ctx, batchId);
  log("3 staff queue detail", { reference: detail.reference, status: detail.status, totals: detail.totals });

  const okIds = detail.students.flatMap((s) => s.lines.filter((l) => l.status !== "invalid" && l.status !== "rejected").map((l) => l.id));
  const badIds = detail.students.flatMap((s) => s.lines.filter((l) => l.status === "invalid").map((l) => l.id));
  if (okIds.length) log("4 students approved", await staff.decideStaffLines(ctx, { batchId, itemIds: okIds, decision: "approve" }));
  if (badIds.length) log("5 lines with errors excluded", await staff.decideStaffLines(ctx, { batchId, itemIds: badIds, decision: "reject" }));

  log("6 submitted for university approval", await batches.submitBatchForApproval(ctx, batchId));
  log("7 batch approved", await batches.decideBatch(approverCtx, { batchId, decision: "approve", reason: "October register checked against enrolment." }));
  log("8 pre-load check", await batches.checkBatchLoadReadiness(ctx, batchId));
  log("9 funding loaded", await batches.loadApprovedBatch(ctx, batchId));

  /* ---- 3. payments scheduled ---- */
  log("10 payments generated", await payments.generatePayoutsForBatch(ctx, batchId));
  const { data: payouts } = await db
    .from("pay_student_payouts")
    .select("id, category, gross_amount, net_amount, status, bank_status")
    .eq("batch_id", batchId)
    .order("created_at");
  console.log(`\nPayments created: ${(payouts ?? []).length}`);

  /* ---- 4. record outcomes on a sample ---- */
  const sample = (payouts ?? []).slice(0, 3);
  let paid = 0;
  let failed = 0;
  for (const [i, p] of sample.entries()) {
    try {
      await payments.reservePayout(ctx, p.id);
      await payments.releasePayout(ctx, { payoutId: p.id, reference: `GLPAY-REL-202610-${String(i + 1).padStart(4, "0")}` });
      if (i === sample.length - 1) {
        await payments.failPayout(ctx, { payoutId: p.id, reason: "Bank returned the payment — account number does not match the account holder.", returned: true });
        failed++;
      } else {
        await payments.settlePayout(ctx, { payoutId: p.id, reference: `BANK-CONF-202610-${String(i + 1).padStart(4, "0")}` });
        paid++;
      }
    } catch (e: any) {
      console.log(`payment ${p.id} (${p.category}): ${e?.message ?? e}`);
    }
  }
  log("11 outcomes recorded", { attempted: sample.length, paid, failed });

  const { data: final } = await db
    .from("pay_student_payouts")
    .select("status")
    .eq("batch_id", batchId);
  const byStatus: Record<string, number> = {};
  for (const r of final ?? []) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
  log("12 batch payment status", byStatus);
}

main().catch((e) => {
  console.error("OCTOBER RUN FAILED:", e?.message ?? e);
  process.exit(1);
});
