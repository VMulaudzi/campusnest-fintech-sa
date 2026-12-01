import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { StaffPaymentBatch, StaffPaymentRow, StaffPaymentsWorkspace } from "@/lib/staff-payments.server";

export type { StaffPaymentBatch, StaffPaymentRow, StaffPaymentsWorkspace };

export const getStaffPayments = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId?: string | null }) => data ?? {})
  .handler(async ({ data, context }) => {
    const { loadStaffPayments } = await import("@/lib/staff-payments.server");
    return loadStaffPayments(context as any, data ?? {});
  });

export const scheduleStaffMonthPayments = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string; payOn: string }) => data)
  .handler(async ({ data, context }) => {
    const { scheduleStaffPayments } = await import("@/lib/staff-payments.server");
    return scheduleStaffPayments(context as any, data);
  });

export const recordStaffStudentPayment = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      payoutId: string;
      outcome: "paid" | "failed";
      reference?: string | null;
      paidOn?: string | null;
      note?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { recordStaffPayment } = await import("@/lib/staff-payments.server");
    return recordStaffPayment(context as any, data);
  });
