import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { Receipt } from "@/lib/receipt.server";

export type { Receipt };

/** Loads a checkout receipt for the signed-in provider and emails them a copy. */
export const getCheckoutReceipt = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { environment: "sandbox" | "live"; transactionId: string; email?: string }) => {
    if (!data.transactionId || !/^txn_[A-Za-z0-9]+$/.test(data.transactionId)) {
      throw new Error("A valid transaction reference is required.");
    }
    return data;
  })
  .handler(async ({ data, context }): Promise<Receipt> => {
    const { loadReceipt, emailReceipt } = await import("@/lib/receipt.server");
    const receipt = await loadReceipt(context as any, data.environment, data.transactionId);
    const emailedTo = await emailReceipt(context as any, receipt, data.email ?? null);
    return { ...receipt, emailedTo };
  });
