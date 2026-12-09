import { createServerFn } from "@tanstack/react-start";
import { carrySessionToken, authenticateSessionContext } from "@/lib/session-auth-middleware";
import type { FundingAudit, AuditFilters } from "@/lib/pay-funding-audit.server";

export type {
  FundingAudit,
  AuditFilters,
  AuditRow,
  AuditIssue,
} from "@/lib/pay-funding-audit.server";

export const getFundingAudit = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: AuditFilters) => data ?? {})
  .handler(async ({ data, context }): Promise<FundingAudit> => {
    const auth = await authenticateSessionContext(context);
    const { loadFundingAudit } = await import("@/lib/pay-funding-audit.server");
    return loadFundingAudit(auth, data ?? {});
  });
