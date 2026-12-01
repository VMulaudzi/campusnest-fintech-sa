import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { PayCategory, WalletSummary } from "@/lib/growlink-pay.server";

export type { PayCategory, WalletSummary };

export const getMyWallet = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<WalletSummary> => {
    const { loadWallet } = await import("@/lib/growlink-pay.server");
    return loadWallet(context as any);
  });

/** Staff only: set a student's payment PIN. */
export const setPayPin = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { studentId: string; pin: string }) => data)
  .handler(async ({ data, context }) => {
    const { setWalletPin } = await import("@/lib/growlink-pay.server");
    return setWalletPin(context as any, data);
  });

/** Staff only: set a student's monthly wallet spending limit. */
export const setPayMonthlyLimit = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { studentId: string; monthlyLimit: number }) => data)
  .handler(async ({ data, context }) => {
    const { setWalletMonthlyLimit } = await import("@/lib/growlink-pay.server");
    return setWalletMonthlyLimit(context as any, data);
  });

export const createPayAuthorization = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    accommodationId: string | null;
    invoiceId: string | null;
    amount: number;
    category: PayCategory;
    periodMonth: string | null;
    escrowCondition: string | null;
    notes: string | null;
  }) => data)
  .handler(async ({ data, context }) => {
    const { createAuthorization } = await import("@/lib/growlink-pay.server");
    return createAuthorization(context as any, data);
  });

export const requestPayCode = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { authorizationId: string }) => data)
  .handler(async ({ data, context }) => {
    const { issueOneTimeCode } = await import("@/lib/growlink-pay.server");
    return issueOneTimeCode(context as any, data.authorizationId);
  });

export const approvePayAuthorization = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { authorizationId: string; pin: string; code: string }) => data)
  .handler(async ({ data, context }) => {
    const { approveAuthorization } = await import("@/lib/growlink-pay.server");
    return approveAuthorization(context as any, data);
  });

export const cancelPayAuthorization = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { authorizationId: string; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { cancelAuthorization } = await import("@/lib/growlink-pay.server");
    return cancelAuthorization(context as any, data.authorizationId, data.reason);
  });

export const loadPayAllocation = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    studentId: string;
    bursaryId: string | null;
    category: PayCategory;
    periodMonth: string;
    amount: number;
    notes: string | null;
  }) => data)
  .handler(async ({ data, context }) => {
    const { loadAllocation } = await import("@/lib/growlink-pay.server");
    return loadAllocation(context as any, data);
  });

export const markPayEscrowMet = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { authorizationId: string }) => data)
  .handler(async ({ data, context }) => {
    const { markEscrowMet } = await import("@/lib/growlink-pay.server");
    return markEscrowMet(context as any, data.authorizationId);
  });

export const releasePayPayment = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { authorizationId: string; reference: string }) => data)
  .handler(async ({ data, context }) => {
    const { releasePayment } = await import("@/lib/growlink-pay.server");
    return releasePayment(context as any, data.authorizationId, data.reference);
  });

export const rejectPayPayment = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { authorizationId: string; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { rejectPayment } = await import("@/lib/growlink-pay.server");
    return rejectPayment(context as any, data.authorizationId, data.reason);
  });
