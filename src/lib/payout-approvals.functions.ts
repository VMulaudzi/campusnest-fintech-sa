import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  PayoutApproval,
  PayoutApprovalOverview,
  PayoutRule,
  PayoutRuleInput,
} from "@/lib/payout-approvals.server";

export type { PayoutApproval, PayoutApprovalOverview, PayoutRule, PayoutRuleInput };

export const getPayoutApprovals = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<PayoutApprovalOverview> => {
    const { loadPayoutApprovalOverview } = await import("@/lib/payout-approvals.server");
    return loadPayoutApprovalOverview(context);
  });

export const savePayoutApprovalRules = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: PayoutRuleInput) => data)
  .handler(async ({ data, context }) => {
    const { savePayoutRules } = await import("@/lib/payout-approvals.server");
    return savePayoutRules(context, data);
  });

export const decidePayout = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      approvalId: string;
      as: "agent" | "finance";
      decision: "approved" | "rejected";
      notes: string;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { decidePayoutApproval } = await import("@/lib/payout-approvals.server");
    return decidePayoutApproval(context, data);
  });

export const cancelPayout = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { approvalId: string }) => data)
  .handler(async ({ data, context }) => {
    const { cancelPayoutApproval } = await import("@/lib/payout-approvals.server");
    return cancelPayoutApproval(context, data.approvalId);
  });
