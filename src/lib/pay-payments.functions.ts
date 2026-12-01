import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  BankAccountInput,
  BankAccountRow,
  ExceptionRow,
  FeeRuleInput,
  FeeRuleRow,
  FeeWorkspace,
  PaymentsWorkspace,
  PayoutRow,
  StatementFilters,
  StatementLine,
  StatementReport,
} from "@/lib/pay-payments.server";

export type {
  BankAccountInput,
  BankAccountRow,
  ExceptionRow,
  FeeRuleInput,
  FeeRuleRow,
  FeeWorkspace,
  PaymentsWorkspace,
  PayoutRow,
  StatementFilters,
  StatementLine,
  StatementReport,
};

export const getPaymentsWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<PaymentsWorkspace> => {
    const { loadPaymentsWorkspace } = await import("@/lib/pay-payments.server");
    return loadPaymentsWorkspace(context as any);
  });

export const getFeeWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<FeeWorkspace> => {
    const { loadFeeWorkspace } = await import("@/lib/pay-payments.server");
    return loadFeeWorkspace(context as any);
  });

export const savePayFeeRule = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: FeeRuleInput) => data)
  .handler(async ({ data, context }) => {
    const { saveFeeRule } = await import("@/lib/pay-payments.server");
    return saveFeeRule(context as any, data);
  });

export const setPayFeeRuleActive = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { ruleId: string; active: boolean; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { setFeeRuleActive } = await import("@/lib/pay-payments.server");
    return setFeeRuleActive(context as any, data);
  });

export const saveStudentBank = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: BankAccountInput) => data)
  .handler(async ({ data, context }) => {
    const { saveStudentBankAccount } = await import("@/lib/pay-payments.server");
    return saveStudentBankAccount(context as any, data);
  });

export const decideStudentBank = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accountId: string; decision: "verify" | "fail" | "hold"; reason?: string | null }) => data)
  .handler(async ({ data, context }) => {
    const { decideStudentBankAccount } = await import("@/lib/pay-payments.server");
    return decideStudentBankAccount(context as any, data);
  });

export const generateBatchPayouts = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string }) => data)
  .handler(async ({ data, context }) => {
    const { generatePayoutsForBatch } = await import("@/lib/pay-payments.server");
    return generatePayoutsForBatch(context as any, data.batchId);
  });

export const reserveStudentPayout = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { payoutId: string }) => data)
  .handler(async ({ data, context }) => {
    const { reservePayout } = await import("@/lib/pay-payments.server");
    return reservePayout(context as any, data.payoutId);
  });

export const releaseStudentPayout = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { payoutId: string; reference: string }) => data)
  .handler(async ({ data, context }) => {
    const { releasePayout } = await import("@/lib/pay-payments.server");
    return releasePayout(context as any, data);
  });

export const settleStudentPayout = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { payoutId: string; reference?: string | null }) => data)
  .handler(async ({ data, context }) => {
    const { settlePayout } = await import("@/lib/pay-payments.server");
    return settlePayout(context as any, data);
  });

export const failStudentPayout = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { payoutId: string; reason: string; returned?: boolean }) => data)
  .handler(async ({ data, context }) => {
    const { failPayout } = await import("@/lib/pay-payments.server");
    return failPayout(context as any, data);
  });

export const reverseStudentPayout = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { payoutId: string; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { reversePayout } = await import("@/lib/pay-payments.server");
    return reversePayout(context as any, data);
  });

export const resolvePayException = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { exceptionId: string }) => data)
  .handler(async ({ data, context }) => {
    const { resolveException } = await import("@/lib/pay-payments.server");
    return resolveException(context as any, data.exceptionId);
  });

export const getPayStatements = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: StatementFilters) => data ?? {})
  .handler(async ({ data, context }): Promise<StatementReport> => {
    const { loadStatements } = await import("@/lib/pay-payments.server");
    return loadStatements(context as any, data ?? {});
  });

export const getMyPaymentStatement = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { loadMyStatement } = await import("@/lib/pay-payments.server");
    return loadMyStatement(context as any);
  });
