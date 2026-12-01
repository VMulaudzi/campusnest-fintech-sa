import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { PayAuditRow } from "@/lib/pay-approval-audit.server";

export type { PayAuditRow };

/** The payment approval and release history the signed-in staff member may see. */
export const getPayApprovalAudit = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { days?: number; search?: string | null; action?: string | null }) => ({
    days: Math.min(365, Math.max(1, Number(data?.days ?? 30))),
    search: data?.search ? String(data.search).slice(0, 120) : null,
    action: data?.action ? String(data.action).slice(0, 60) : null,
  }))
  .handler(async ({ context, data }) => {
    const { buildPayApprovalAudit } = await import("@/lib/pay-approval-audit.server");
    return buildPayApprovalAudit(context.supabase, data);
  });
