import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  ReconGroup,
  ReconIssue,
  ReconLine,
  ReconReport,
} from "@/lib/escrow-reconciliation.server";

export type { ReconGroup, ReconIssue, ReconLine, ReconReport };

export const getEscrowReconciliation = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { from?: string | null; to?: string | null }) => data ?? {})
  .handler(async ({ data, context }): Promise<ReconReport> => {
    const { loadEscrowReconciliation } = await import("@/lib/escrow-reconciliation.server");
    return loadEscrowReconciliation(context, data ?? {});
  });
