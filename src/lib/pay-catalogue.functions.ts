import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  CatalogueWorkspace,
  CategoryInput,
  FundingCategory,
  FundingProfile,
  FundingWorkspace,
  LedgerEntry,
  MyFunding,
  ProfileInput,
} from "@/lib/pay-catalogue.server";

export type {
  CatalogueWorkspace,
  CategoryInput,
  FundingCategory,
  FundingProfile,
  FundingWorkspace,
  LedgerEntry,
  MyFunding,
  ProfileInput,
};

export const getFundingCatalogue = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<CatalogueWorkspace> => {
    const { loadCatalogue } = await import("@/lib/pay-catalogue.server");
    return loadCatalogue(context);
  });

export const saveFundingCategory = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: CategoryInput) => data)
  .handler(async ({ data, context }): Promise<FundingCategory> => {
    const { saveCategory } = await import("@/lib/pay-catalogue.server");
    return saveCategory(context, data);
  });

export const getStudentFunding = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      academicYear?: number | null;
      funderId?: string | null;
      universityId?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }): Promise<FundingWorkspace> => {
    const { loadFundingWorkspace } = await import("@/lib/pay-catalogue.server");
    return loadFundingWorkspace(context, data ?? {});
  });

export const saveStudentFundingProfile = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: ProfileInput) => data)
  .handler(async ({ data, context }): Promise<string> => {
    const { saveProfile } = await import("@/lib/pay-catalogue.server");
    return saveProfile(context, data);
  });

export const saveStudentAllocation = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      profileId: string;
      categoryId: string;
      approvedAmount: number;
      paymentFrequency: string;
      notes?: string | null;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { saveAllocation } = await import("@/lib/pay-catalogue.server");
    await saveAllocation(context, data);
    return { ok: true };
  });

export const setStudentFundingStatus = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { profileId: string; status: string; reason?: string | null }) => data)
  .handler(async ({ data, context }) => {
    const { setProfileStatus } = await import("@/lib/pay-catalogue.server");
    await setProfileStatus(context, data);
    return { ok: true };
  });

export const reallocateStudentFunding = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(
    (data: {
      profileId: string;
      fromCategoryId: string;
      toCategoryId: string;
      amount: number;
      reason: string;
    }) => data,
  )
  .handler(async ({ data, context }) => {
    const { reallocate } = await import("@/lib/pay-catalogue.server");
    await reallocate(context, data);
    return { ok: true };
  });

export const getStudentFundingLedger = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { profileId: string }) => data)
  .handler(async ({ data, context }): Promise<LedgerEntry[]> => {
    const { loadStudentLedger } = await import("@/lib/pay-catalogue.server");
    return loadStudentLedger(context, data.profileId);
  });

/** The signed-in student's own funding profile, allocations and ledger. */
export const getMyFunding = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }): Promise<MyFunding> => {
    const { loadMyFunding } = await import("@/lib/pay-catalogue.server");
    return loadMyFunding(context);
  });
