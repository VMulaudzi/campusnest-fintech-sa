import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  EscrowWorkspace,
  ProgrammeAccount,
  ProgrammeAccountInput,
} from "@/lib/pay-escrow.server";

export type { EscrowWorkspace, ProgrammeAccount, ProgrammeAccountInput };

export const getEscrowWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<EscrowWorkspace> => {
    const { loadEscrowWorkspace } = await import("@/lib/pay-escrow.server");
    return loadEscrowWorkspace(context);
  });

export const saveEscrowProgrammeAccount = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: ProgrammeAccountInput) => data)
  .handler(async ({ data, context }) => {
    const { saveProgrammeAccount } = await import("@/lib/pay-escrow.server");
    return saveProgrammeAccount(context, data);
  });

export const submitEscrowProgrammeAccount = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accountId: string }) => data)
  .handler(async ({ data, context }) => {
    const { submitProgrammeAccount } = await import("@/lib/pay-escrow.server");
    return submitProgrammeAccount(context, data.accountId);
  });

export const decideEscrowProgrammeAccount = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: { accountId: string; decision: "activate" | "reject"; notes: string }) => data,
  )
  .handler(async ({ data, context }) => {
    const { decideProgrammeAccount } = await import("@/lib/pay-escrow.server");
    return decideProgrammeAccount(context, data);
  });

export const suspendEscrowProgrammeAccount = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accountId: string; suspend: boolean; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { setProgrammeAccountSuspension } = await import("@/lib/pay-escrow.server");
    return setProgrammeAccountSuspension(context, data);
  });

export const recordEscrowDeposit = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      accountId: string;
      amount: number;
      reference?: string | null;
      description?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { depositToEscrow } = await import("@/lib/pay-escrow.server");
    return depositToEscrow(context, data);
  });

export const closeEscrowProgrammeAccount = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { accountId: string; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const { closeProgrammeAccount } = await import("@/lib/pay-escrow.server");
    return closeProgrammeAccount(context, data);
  });
