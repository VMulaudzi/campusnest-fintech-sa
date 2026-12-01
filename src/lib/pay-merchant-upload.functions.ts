import { createServerFn } from "@tanstack/react-start";
import { carrySessionToken, authenticateSessionContext } from "@/lib/session-auth-middleware";
import type { MerchantRowInput, MerchantPreviewResult, MerchantApplyResult } from "@/lib/pay-merchant-upload";

export type { MerchantPreviewResult, MerchantApplyResult };

export const previewMerchantBulkUpload = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { rows: MerchantRowInput[] }) => data)
  .handler(async ({ data, context }) => {
    const ctx = await authenticateSessionContext(context);
    const { previewMerchantUpload } = await import("@/lib/pay-merchant-upload.server");
    return previewMerchantUpload(ctx as any, data);
  });

export const applyMerchantBulkUpload = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { rows: MerchantRowInput[] }) => data)
  .handler(async ({ data, context }) => {
    const ctx = await authenticateSessionContext(context);
    const { applyMerchantUpload } = await import("@/lib/pay-merchant-upload.server");
    return applyMerchantUpload(ctx as any, data);
  });
