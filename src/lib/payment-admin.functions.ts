import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  PaymentAdminOverview,
  PaymentRecord,
  PaymentRecordKind,
} from "@/lib/payment-admin.server";

export type { PaymentAdminOverview, PaymentRecord, PaymentRecordKind };

type Env = "sandbox" | "live";

export const getPaymentRecords = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { environment: Env | "all" }) => data)
  .handler(async ({ data, context }): Promise<PaymentAdminOverview> => {
    const { loadPaymentRecords } = await import("@/lib/payment-admin.server");
    return loadPaymentRecords(context, data.environment);
  });

export const retriggerAssessmentUnlock = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { purchaseId: string; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { retriggerUnlock } = await import("@/lib/payment-admin.server");
    return retriggerUnlock(context, data.purchaseId, data.reason);
  });

export const resyncPaymentStatus = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      kind: "assessment" | "placement";
      recordId: string;
      transactionId: string;
      environment: Env;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { resyncPaddleStatus } = await import("@/lib/payment-admin.server");
    return resyncPaddleStatus(context, data);
  });
