import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { loadBillingSummary, scheduleBuildingQuantity, stagePlacementBatch } from "@/lib/billing.server";
import type { BillingSummary, PurchaseHistoryRow } from "@/lib/billing.server";

type Env = "sandbox" | "live";
export type { BillingSummary, PurchaseHistoryRow };

export const getBillingSummary = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { environment: Env }) => data)
  .handler(async ({ data, context }): Promise<BillingSummary> => {
    return loadBillingSummary(context as any, data.environment);
  });

/** Stage a batch of R100 placement charges so a provider can pay them in one checkout. */
export const createPlacementBatch = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { environment: Env }) => data)
  .handler(async ({ data, context }) => {
    return stagePlacementBatch(context as any, data.environment);
  });

export const changeBuildingQuantity = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { environment: Env }) => data)
  .handler(async ({ data, context }) => scheduleBuildingQuantity(context as any, data.environment));

export const getPurchaseHistory = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { environment: Env }) => data)
  .handler(async ({ data, context }): Promise<PurchaseHistoryRow[]> => {
    const { loadPurchaseHistory } = await import("@/lib/billing.server");
    return loadPurchaseHistory(context as any, data.environment);
  });
