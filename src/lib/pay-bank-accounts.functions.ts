import { createServerFn } from "@tanstack/react-start";
import { carrySessionToken, authenticateSessionContext } from "@/lib/session-auth-middleware";
import type {
  BankAccountInput,
  BankAccountRow,
  BankAccountsOverview,
  BankReviewStatus,
} from "@/lib/pay-bank-accounts.server";

export type { BankAccountInput, BankAccountRow, BankAccountsOverview, BankReviewStatus };

export const getBankAccounts = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .handler(async ({ context }): Promise<BankAccountsOverview> => {
    const ctx = await authenticateSessionContext(context);
    const { loadBankAccounts } = await import("@/lib/pay-bank-accounts.server");
    return loadBankAccounts(ctx);
  });

export const saveBankAccountDetails = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: BankAccountInput) => data)
  .handler(async ({ data, context }): Promise<BankAccountRow> => {
    const ctx = await authenticateSessionContext(context);
    const { saveBankAccount } = await import("@/lib/pay-bank-accounts.server");
    return saveBankAccount(ctx, data);
  });

export const setBankAccountVerification = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator(
    (data: { kind: "escrow" | "merchant"; id: string; status: BankReviewStatus }) => data,
  )
  .handler(async ({ data, context }): Promise<BankAccountRow> => {
    const ctx = await authenticateSessionContext(context);
    const { setBankAccountStatus } = await import("@/lib/pay-bank-accounts.server");
    return setBankAccountStatus(ctx, data);
  });
