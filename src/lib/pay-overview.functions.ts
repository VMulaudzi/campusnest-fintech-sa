import { createServerFn } from "@tanstack/react-start";
import { carrySessionToken, authenticateSessionContext } from "@/lib/session-auth-middleware";
import type { FundingOverview, OverviewFilters } from "@/lib/pay-overview.server";

export type {
  FundingOverview,
  OverviewFilters,
  OverviewResidence,
  OverviewStudent,
} from "@/lib/pay-overview.server";

export const getFundingOverview = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: OverviewFilters) => data ?? {})
  .handler(async ({ data, context }): Promise<FundingOverview> => {
    const auth = await authenticateSessionContext(context);
    const { loadFundingOverview } = await import("@/lib/pay-overview.server");
    return loadFundingOverview(auth, data ?? {});
  });
