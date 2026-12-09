import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";
import type { CompletionNotifyResult } from "@/lib/maintenance-completion-notify.server";

export type { CompletionNotifyResult };

/** Staff/provider console: notify the student + reporter that a job is completed. */
export const notifyMaintenanceCompleted = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .inputValidator((d: { requestId: string }) => {
    if (!d?.requestId) throw new Error("Missing request id");
    return d;
  })
  .handler(async ({ data, context }): Promise<CompletionNotifyResult> => {
    // The caller must be able to see the request under RLS before we notify.
    const { data: visible, error } = await context.supabase
      .from("maintenance_requests")
      .select("id")
      .eq("id", data.requestId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!visible) throw new Error("Maintenance request not found or not visible to you.");
    const { sendMaintenanceCompletionNotice } =
      await import("@/lib/maintenance-completion-notify.server");
    return sendMaintenanceCompletionNotice({
      requestId: data.requestId,
      actorUserId: context.userId,
    });
  });

/** Service-provider completion portal: authorised by the secret completion token. */
export const notifyMaintenanceCompletedByToken = createServerFn({ method: "POST" })
  .inputValidator((d: { token: string }) => {
    if (!d?.token) throw new Error("Missing completion token");
    return d;
  })
  .handler(async ({ data }): Promise<CompletionNotifyResult> => {
    const { sendMaintenanceCompletionNotice } =
      await import("@/lib/maintenance-completion-notify.server");
    return sendMaintenanceCompletionNotice({ token: data.token, actorUserId: null });
  });
