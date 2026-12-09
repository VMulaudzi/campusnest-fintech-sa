import { createServerFn } from "@tanstack/react-start";
import { carrySessionToken, authenticateSessionContext } from "@/lib/session-auth-middleware";
import type { FundedProfileRow, LoadOptions } from "@/lib/pay-student-load.server";

export type { FundedProfileRow, LoadOptions };

export const getStudentLoadOptions = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .handler(async ({ context }): Promise<LoadOptions> => {
    const ctx = await authenticateSessionContext(context);
    const { loadStudentLoadOptions } = await import("@/lib/pay-student-load.server");
    return loadStudentLoadOptions(ctx);
  });

export const getFundedProfiles = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator(
    (data: {
      universityId?: string | null;
      funderId?: string | null;
      academicYear?: number | null;
    }) => data ?? {},
  )
  .handler(async ({ data, context }): Promise<FundedProfileRow[]> => {
    const ctx = await authenticateSessionContext(context);
    const { loadFundedProfiles } = await import("@/lib/pay-student-load.server");
    return loadFundedProfiles(ctx, data ?? {});
  });

export const suspendStudentFunding = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { profileId: string; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const ctx = await authenticateSessionContext(context);
    const { suspendFundedStudent } = await import("@/lib/pay-student-load.server");
    return suspendFundedStudent(ctx, data);
  });

export const reinstateStudentFunding = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { profileId: string }) => data)
  .handler(async ({ data, context }) => {
    const ctx = await authenticateSessionContext(context);
    const { reinstateFundedStudent } = await import("@/lib/pay-student-load.server");
    return reinstateFundedStudent(ctx, data);
  });

export const removeStudentFunding = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator((data: { profileId: string; reason: string }) => data)
  .handler(async ({ data, context }) => {
    const ctx = await authenticateSessionContext(context);
    const { removeFundedStudent } = await import("@/lib/pay-student-load.server");
    return removeFundedStudent(ctx, data);
  });

export const linkFundedStudentsPortal = createServerFn({ method: "POST" })
  .middleware([carrySessionToken])
  .inputValidator(
    (data: {
      universityId?: string | null;
      funderId?: string | null;
      academicYear?: number | null;
    }) => data ?? {},
  )
  .handler(async ({ data, context }) => {
    const ctx = await authenticateSessionContext(context);
    const { linkFundedStudentsToPortal } = await import("@/lib/pay-student-load.server");
    return linkFundedStudentsToPortal(ctx, data ?? {});
  });
