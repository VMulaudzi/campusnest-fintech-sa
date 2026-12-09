import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  BankPartner,
  BankPartnerInput,
  BankPartnerOverview,
} from "@/lib/pay-bank-partner.server";

export type { BankPartner, BankPartnerInput, BankPartnerOverview };

export const getBankPartners = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<BankPartnerOverview> => {
    const { loadBankPartners } = await import("@/lib/pay-bank-partner.server");
    return loadBankPartners(context);
  });

export const upsertBankPartner = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: BankPartnerInput) => data)
  .handler(async ({ data, context }): Promise<BankPartner> => {
    const { saveBankPartner } = await import("@/lib/pay-bank-partner.server");
    return saveBankPartner(context, data);
  });

export const makeBankPartnerActive = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { partnerId: string }) => data)
  .handler(async ({ data, context }): Promise<BankPartner> => {
    const { activateBankPartner } = await import("@/lib/pay-bank-partner.server");
    return activateBankPartner(context, data.partnerId);
  });

export const checkBankPartnerConnection = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { partnerId: string }) => data)
  .handler(async ({ data, context }): Promise<BankPartner> => {
    const { testBankPartner } = await import("@/lib/pay-bank-partner.server");
    return testBankPartner(context, data.partnerId);
  });
