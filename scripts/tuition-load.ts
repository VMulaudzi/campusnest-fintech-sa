/** Re-load October so the Eskom tuition lines (now carrying the institution and a fee
 *  statement reference) are approved, loaded and turned into payments. */
import * as XLSX from "xlsx";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mapRecord } from "@/lib/pay-bulk-upload";
import * as bulk from "@/lib/pay-bulk-upload.server";
import * as batches from "@/lib/pay-batches.server";
import * as staff from "@/lib/staff-approvals.server";
import * as payments from "@/lib/pay-payments.server";
const db = supabaseAdmin as any;
const ctx = { supabase: db, userId: "455b8a99-8eb0-4890-9a13-3e70be421217", claims: { email: "andymatakanye@me.com" } };
const approverCtx = { supabase: db, userId: "3b2aab1d-7d31-494f-88b4-7680090f4dc6", claims: { email: "approver@grow-link.co.za" } };
const UNIVEN = "7655fe98-b390-45a3-8d97-213fa5531cc3";
const PERIOD = "2026-10-01";
const log = (s: string, d: unknown) => console.log(`\n== ${s}\n${JSON.stringify(d, null, 2).slice(0, 2000)}`);

const open = await db.from("pay_batches").select("id, status").eq("university_id", UNIVEN).eq("period_month", PERIOD).maybeSingle();
if (open.data && !["draft", "changes_uploaded", "validated", "rejected", "under_review"].includes(open.data.status)) {
  await db.from("pay_batches").update({ status: "draft", approved_at: null, approved_by: null, submitted_at: null }).eq("id", open.data.id);
  console.log(`Reopened October batch (was ${open.data.status}).`);
}

const wb = XLSX.readFile("/mnt/user-uploads/Grow_Link_Student_Upload.xlsx");
const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]!]!, { defval: "" }).map((r, i) => {
  const row: any = mapRecord(r, i + 2); row.periodMonth = PERIOD; row.startDate = PERIOD; return row;
});
const applied = await bulk.applyFundedUpload(ctx, { universityId: UNIVEN, periodMonth: PERIOD, rows });
log("applied", { ...applied, errors: applied.errors.slice(0, 5), errorCount: applied.errors.length });
const batchId = applied.batchId;

const tuition = await db.from("pay_batch_items").select("id, full_name, amount, beneficiary_name, invoice_reference, status").eq("batch_id", batchId).eq("category", "tuition");
log("tuition lines in the batch", { count: tuition.data?.length ?? 0, sample: (tuition.data ?? []).slice(0, 3) });

const detail = await staff.getStaffBatch(ctx, batchId);
const okIds = detail.students.flatMap((s) => s.lines.filter((l) => l.status !== "invalid" && l.status !== "rejected" && l.status !== "approved").map((l) => l.id));
if (okIds.length) log("approved lines", await staff.decideStaffLines(ctx, { batchId, itemIds: okIds, decision: "approve" }));
log("submitted", await batches.submitBatchForApproval(ctx, batchId));
log("batch approved", await batches.decideBatch(approverCtx, { batchId, decision: "approve", reason: "October register including Eskom tuition." }));
log("funding loaded", await batches.loadApprovedBatch(ctx, batchId));
log("payments generated", await payments.generatePayoutsForBatch(ctx, batchId));

const out = await db.from("pay_student_payouts").select("category, status").eq("batch_id", batchId);
const byCat: Record<string, number> = {};
for (const r of out.data ?? []) byCat[`${r.category}:${r.status}`] = (byCat[`${r.category}:${r.status}`] ?? 0) + 1;
log("payments by category and status", byCat);
