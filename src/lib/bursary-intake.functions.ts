import { createServerFn } from "@tanstack/react-start";
import { authenticateSessionContext, carrySessionToken } from "@/lib/session-auth-middleware";

async function withBursaryContext<T>(
  context: unknown,
  action: (authenticated: Awaited<ReturnType<typeof authenticateSessionContext>>) => Promise<T>,
) {
  const authenticated = await authenticateSessionContext(context);
  return action(authenticated);
}

export const getFundedApplicants = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { academicYear?: number | null; periodMonth?: string | null; funderId?: string | null }) => data)
  .handler(async ({ data, context }) => {
    try {
      return await withBursaryContext(context, async (authenticated) => {
        const { listFundedApplicants } = await import("@/lib/bursary-intake.server");
        return listFundedApplicants(authenticated, data);
      });
    } catch (e: unknown) {
      // Never let an empty/unserialisable failure reach the page as a blank
      // "did not respond" message — log it and return the real reason.
      const detail = e instanceof Error ? e.message : String(e);
      console.error("[bursaries] funded applicants failed", detail, e);
      throw new Error(`Funding data could not be read: ${detail}`);
    }
  });

export const openBursaryMonth = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { academicYear: number; periodMonth: string; applicationIds: string[] }) => data)
  .handler(async ({ data, context }) => {
    return withBursaryContext(context, async (authenticated) => {
      const { openMonthlyConfirmations } = await import("@/lib/bursary-intake.server");
      return openMonthlyConfirmations(authenticated, data);
    });
  });

export const decideBursaryMonth = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { studentId: string; periodMonth: string; status: "confirmed" | "declined"; notes?: string | null }) => data)
  .handler(async ({ data, context }) => {
    return withBursaryContext(context, async (authenticated) => {
      const { decideConfirmation } = await import("@/lib/bursary-intake.server");
      return decideConfirmation(authenticated, data);
    });
  });

export const syncApplicationBursaries = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { academicYear: number; applicationIds: string[] }) => data)
  .handler(async ({ data, context }) => {
    return withBursaryContext(context, async (authenticated) => {
      const { syncBursariesFromApplications } = await import("@/lib/bursary-intake.server");
      return syncBursariesFromApplications(authenticated, data);
    });
  });

export const pushConfirmedBursariesToBatch = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { academicYear: number; periodMonth: string; funderId?: string | null }) => data)
  .handler(async ({ data, context }) => {
    return withBursaryContext(context, async (authenticated) => {
      const { pushConfirmedToBatch } = await import("@/lib/bursary-intake.server");
      return pushConfirmedToBatch(authenticated, data);
    });
  });
