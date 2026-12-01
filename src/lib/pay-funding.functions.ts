import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type {
  AllowanceRule,
  StudentAllowanceRow,
  TransportApplication,
} from "@/lib/pay-funding.server";

export type { AllowanceRule, StudentAllowanceRow, TransportApplication };

export const getAllowanceWorkspace = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { funderId?: string | null; academicYear?: number | null }) => data)
  .handler(async ({ data, context }) => {
    const { loadAllowanceWorkspace } = await import("@/lib/pay-funding.server");
    return loadAllowanceWorkspace(context as any, data);
  });

export const saveFunderAllowance = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    id?: string | null;
    funderId: string;
    universityId: string | null;
    academicYear: number;
    category: string;
    appliesTo: "all" | "resident" | "non_resident";
    monthlyAmount: number;
    months: number;
    annualCap: number | null;
    notes: string | null;
  }) => data)
  .handler(async ({ data, context }) => {
    const { saveAllowanceRule } = await import("@/lib/pay-funding.server");
    return saveAllowanceRule(context as any, data);
  });

export const setFunderAllowanceLock = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { id: string; locked: boolean }) => data)
  .handler(async ({ data, context }) => {
    const { setAllowanceRuleLock } = await import("@/lib/pay-funding.server");
    return setAllowanceRuleLock(context as any, data);
  });

export const deleteFunderAllowance = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { id: string }) => data)
  .handler(async ({ data, context }) => {
    const { deleteAllowanceRule } = await import("@/lib/pay-funding.server");
    return deleteAllowanceRule(context as any, data.id);
  });

export const previewFundedAllowances = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { funderId: string; academicYear: number; periodMonth: string }) => data)
  .handler(async ({ data, context }) => {
    const { previewFundedStudents } = await import("@/lib/pay-funding.server");
    return previewFundedStudents(context as any, data);
  });

export const loadFundedAllowancesFn = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    funderId: string;
    academicYear: number;
    periodMonth: string;
    studentIds: string[];
  }) => data)
  .handler(async ({ data, context }) => {
    const { loadFundedAllowances } = await import("@/lib/pay-funding.server");
    return loadFundedAllowances(context as any, data);
  });

export const listTransportApplicationsFn = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: { funderId?: string | null; status?: string | null }) => data)
  .handler(async ({ data, context }) => {
    const { listTransportApplications } = await import("@/lib/pay-funding.server");
    return listTransportApplications(context as any, data);
  });

export const decideTransportApplicationFn = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    id: string;
    decision: "approve" | "reject";
    amount: number | null;
    reason: string | null;
  }) => data)
  .handler(async ({ data, context }) => {
    const { decideTransportApplication } = await import("@/lib/pay-funding.server");
    return decideTransportApplication(context as any, data);
  });

export const applyForTransportFn = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((data: {
    academicYear: number;
    homeAddress: string;
    distanceKm: number | null;
    reason: string;
    requestedAmount: number | null;
  }) => data)
  .handler(async ({ data, context }) => {
    const { applyForTransport } = await import("@/lib/pay-funding.server");
    return applyForTransport(context as any, data);
  });

export const getMyTransportApplications = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { myTransportApplications } = await import("@/lib/pay-funding.server");
    return myTransportApplications(context as any);
  });
