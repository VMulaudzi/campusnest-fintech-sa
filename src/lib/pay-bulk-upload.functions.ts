import { createServerFn } from "@tanstack/react-start";
import { carrySessionToken, authenticateSessionContext } from "@/lib/session-auth-middleware";
import type { FundedRowInput, PreviewResult, ApplyResult } from "@/lib/pay-bulk-upload";

export type { PreviewResult, ApplyResult };

export const previewFundedStudentUpload = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator(
    (data: {
      universityId: string;
      funderId?: string | null;
      periodMonth: string;
      rows: FundedRowInput[];
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const ctx = await authenticateSessionContext(context);
    const { previewFundedUpload } = await import("@/lib/pay-bulk-upload.server");
    return previewFundedUpload(ctx, data);
  });

export const applyFundedStudentUpload = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator(
    (data: {
      universityId: string;
      funderId?: string | null;
      periodMonth: string;
      rows: FundedRowInput[];
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const ctx = await authenticateSessionContext(context);
    const { applyFundedUpload } = await import("@/lib/pay-bulk-upload.server");
    return applyFundedUpload(ctx, data);
  });
