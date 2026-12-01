import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { BatchRowInput } from "@/lib/pay-batch-validation";
import type { BatchSummary, UploadResult } from "@/lib/pay-batches.server";

export type { BatchSummary, UploadResult };

export const listPayBatches = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { universityId?: string | null }) => data)
  .handler(async ({ data, context }) => {
    const { listBatches } = await import("@/lib/pay-batches.server");
    return listBatches(context as any, data.universityId ?? null);
  });

export const getPayBatch = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string }) => data)
  .handler(async ({ data, context }) => {
    const { getBatchDetail } = await import("@/lib/pay-batches.server");
    return getBatchDetail(context as any, data.batchId);
  });

export const openPayBatch = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    universityId: string;
    periodMonth: string;
    funderId?: string | null;
    title?: string | null;
  }) => data)
  .handler(async ({ data, context }) => {
    const { openMonthlyBatch } = await import("@/lib/pay-batches.server");
    return openMonthlyBatch(context as any, data);
  });

export const uploadPayBatchRows = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string; rows: BatchRowInput[] }) => data)
  .handler(async ({ data, context }) => {
    const { uploadBatchRows } = await import("@/lib/pay-batches.server");
    return uploadBatchRows(context as any, data);
  });

export const addPayBatchRow = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string; row: BatchRowInput }) => data)
  .handler(async ({ data, context }) => {
    const { addBatchRow } = await import("@/lib/pay-batches.server");
    return addBatchRow(context as any, data);
  });

export const removePayBatchRow = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string; itemId: string }) => data)
  .handler(async ({ data, context }) => {
    const { removeBatchRow } = await import("@/lib/pay-batches.server");
    return removeBatchRow(context as any, data);
  });

export const submitPayBatch = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string }) => data)
  .handler(async ({ data, context }) => {
    const { submitBatchForApproval } = await import("@/lib/pay-batches.server");
    return submitBatchForApproval(context as any, data.batchId);
  });

export const decidePayBatch = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string; decision: "approve" | "reject"; reason?: string | null }) => data)
  .handler(async ({ data, context }) => {
    const { decideBatch } = await import("@/lib/pay-batches.server");
    return decideBatch(context as any, data);
  });

export const loadPayBatchFunding = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string }) => data)
  .handler(async ({ data, context }) => {
    const { loadApprovedBatch } = await import("@/lib/pay-batches.server");
    return loadApprovedBatch(context as any, data.batchId);
  });

export const checkPayBatchLoad = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { batchId: string }) => data)
  .handler(async ({ data, context }) => {
    const { checkBatchLoadReadiness } = await import("@/lib/pay-batches.server");
    return checkBatchLoadReadiness(context as any, data.batchId);
  });
