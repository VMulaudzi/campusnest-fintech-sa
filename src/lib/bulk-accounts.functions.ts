import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import { validateProvisionInput } from "@/lib/bulk-accounts";
import {
  listProviderCandidates,
  listRuns,
  listStudentCandidates,
  provisionProviders,
  provisionStudents,
  emailProviderConfigured,
  sendRunWelcomeEmails,
} from "@/lib/bulk-accounts.server";
import { assertBulkAccountAdmin } from "@/lib/bulk-accounts.authz";

/** Email of the signed-in admin running the action, for the audit log. */
function actorEmail(context: { claims?: Record<string, unknown> | null }): string | null {
  const email = context.claims?.["email"];
  return typeof email === "string" ? email : null;
}

/** Bulk-uploaded students eligible for a sign-in account. */
export const getStudentAccountCandidates = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    await assertBulkAccountAdmin(context.supabase, context.userId);
    return listStudentCandidates();
  });

/** Accommodations eligible for a provider sign-in account. */
export const getProviderAccountCandidates = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    await assertBulkAccountAdmin(context.supabase, context.userId);
    return listProviderCandidates();
  });

/** Creates student logins (email = username, student number = password). */
export const createStudentAccounts = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateProvisionInput)
  .handler(async ({ data, context }) => {
    await assertBulkAccountAdmin(context.supabase, context.userId);
    return provisionStudents(data, { userId: context.userId, email: actorEmail(context) });
  });

/** Creates provider logins (contact email = username, cell number = password). */
export const createProviderAccounts = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator(validateProvisionInput)
  .handler(async ({ data, context }) => {
    await assertBulkAccountAdmin(context.supabase, context.userId);
    return provisionProviders(data, { userId: context.userId, email: actorEmail(context) });
  });


/** Audit history of every bulk sign-in provisioning run. */
export const getBulkAccountRuns = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    await assertBulkAccountAdmin(context.supabase, context.userId);
    return listRuns(50);
  });

/** Whether welcome emails can be sent (email provider configured). */
export const getEmailProviderStatus = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    await assertBulkAccountAdmin(context.supabase, context.userId);
    return { configured: emailProviderConfigured() };
  });

/** (Re)sends welcome/onboarding emails for the records of one past run. */
export const sendRunWelcomeEmailsFn = createServerFn({ method: "POST" })
  .inputValidator((input: { runId: string; ids?: string[] }) => {
    if (!input?.runId) throw new Error("runId is required");
    return { runId: input.runId, ids: input.ids?.filter(Boolean) };
  })
  .middleware([requireSessionAuth])
  .handler(async ({ data, context }) => {
    await assertBulkAccountAdmin(context.supabase, context.userId);
    return sendRunWelcomeEmails(data.runId, data.ids);
  });
