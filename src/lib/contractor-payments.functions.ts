import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { ContractorPaymentRow, ContractorPaymentsWorkspace } from "@/lib/contractor-payments.server";

export type { ContractorPaymentRow, ContractorPaymentsWorkspace };

export const getContractorPayments = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { loadContractorPayments } = await import("@/lib/contractor-payments.server");
    return loadContractorPayments(context as any);
  });

export const payContractorJob = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      requestId: string;
      amount: number;
      reference?: string | null;
      paidOn?: string | null;
      note?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { recordContractorPayment } = await import("@/lib/contractor-payments.server");
    return recordContractorPayment(context as any, data);
  });
