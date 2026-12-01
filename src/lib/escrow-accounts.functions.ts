import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  EscrowAccount, EscrowAccountInput, EscrowAgentOption, EscrowEvent, EscrowOverview, EscrowStatus,
} from "@/lib/escrow-accounts.server";

export type { EscrowAccount, EscrowAccountInput, EscrowAgentOption, EscrowEvent, EscrowOverview, EscrowStatus };

export const getEscrowOverview = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<EscrowOverview> => {
    const { loadEscrowOverview } = await import("@/lib/escrow-accounts.server");
    return loadEscrowOverview(context as any);
  });

export const upsertEscrowAccount = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: EscrowAccountInput) => data)
  .handler(async ({ data, context }) => {
    const { saveEscrowAccount } = await import("@/lib/escrow-accounts.server");
    return saveEscrowAccount(context as any, data);
  });

export const setEscrowAgent = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accountId: string; agentUserId: string | null }) => data)
  .handler(async ({ data, context }) => {
    const { assignEscrowAgent } = await import("@/lib/escrow-accounts.server");
    return assignEscrowAgent(context as any, data);
  });

export const submitEscrowForApproval = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accountId: string }) => data)
  .handler(async ({ data, context }) => {
    const { submitEscrowAccount } = await import("@/lib/escrow-accounts.server");
    return submitEscrowAccount(context as any, data.accountId);
  });

export const decideEscrowApproval = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accountId: string; decision: "approved" | "rejected"; notes: string }) => data)
  .handler(async ({ data, context }) => {
    const { decideEscrowAccount } = await import("@/lib/escrow-accounts.server");
    return decideEscrowAccount(context as any, data);
  });

export const toggleEscrowSuspension = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accountId: string; suspend: boolean; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { setEscrowSuspension } = await import("@/lib/escrow-accounts.server");
    return setEscrowSuspension(context as any, data);
  });
