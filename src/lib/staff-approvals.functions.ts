import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { StaffBatchDetail, StaffQueueBatch, StaffStudent, StaffStudentLine } from "@/lib/staff-approvals.server";

/** Only university staff (scoped to their own institution by RLS) review students. */
async function assertUniversityStaff(context: any) {
  const { assertAnyRole } = await import("@/lib/authz");
  await assertAnyRole(context.supabase, context.userId, ["university_staff", "university_approver"],
    "Only university staff can review their institution's students.", "staff approvals");
}

export type { StaffBatchDetail, StaffQueueBatch, StaffStudent, StaffStudentLine };

export const listStaffApprovalQueue = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    await assertUniversityStaff(context);
    const { listStaffQueue } = await import("@/lib/staff-approvals.server");
    return listStaffQueue(context as any);
  });

export const getStaffApprovalBatch = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string }) => data)
  .handler(async ({ data, context }) => {
    await assertUniversityStaff(context);
    const { getStaffBatch } = await import("@/lib/staff-approvals.server");
    return getStaffBatch(context as any, data.batchId);
  });

export const decideStaffStudents = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string; itemIds: string[]; decision: "approve" | "reject" }) => data)
  .handler(async ({ data, context }) => {
    await assertUniversityStaff(context);
    const { decideStaffLines } = await import("@/lib/staff-approvals.server");
    return decideStaffLines(context as any, data);
  });

export const submitStaffBatch = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string }) => data)
  .handler(async ({ data, context }) => {
    await assertUniversityStaff(context);
    const { submitBatchForApproval } = await import("@/lib/pay-batches.server");
    return submitBatchForApproval(context as any, data.batchId);
  });

export const decideStaffBatch = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string; decision: "approve" | "reject"; reason?: string | null }) => data)
  .handler(async ({ data, context }) => {
    await assertUniversityStaff(context);
    const { decideBatch } = await import("@/lib/pay-batches.server");
    return decideBatch(context as any, data);
  });
