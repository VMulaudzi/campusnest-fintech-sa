import type { AppRole } from "@/lib/rbac";
import type { Database } from "@/integrations/supabase/types";
import type { SupabaseClient } from "@supabase/supabase-js";

type RpcClient = Pick<SupabaseClient<Database>, "rpc">;

/**
 * Server-side authorisation guard for server functions.
 * Throws unless the signed-in user holds at least one of the allowed roles.
 * `super_admin` always passes.
 */
export async function assertAnyRole(
  supabase: RpcClient,
  userId: string,
  roles: AppRole[],
  message = "You are not authorised to perform this action.",
  surface = "protected server function",
) {
  for (const role of ["super_admin" as AppRole, ...roles]) {
    const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
    if (data === true) return;
  }
  // Alert super admins: someone reached a privileged routine without the role.
  try {
    const { reportDefinerFunctionDenied } = await import("@/lib/security-alerts.server");
    await reportDefinerFunctionDenied({
      surface,
      actorUserId: userId,
      error: { code: "42501", message },
      details: { required_roles: roles },
    });
  } catch {
    // alerting must never mask the authorisation error
  }
  throw new Error(message);
}

/** Roles allowed to operate Nexus / opportunity sourcing tooling. */
export const NEXUS_ADMIN_ROLES: AppRole[] = ["finance_officer", "manager", "campus_admin"];

/** Roles allowed to send outbound SMS / WhatsApp messages. */
export const MESSAGING_ROLES: AppRole[] = [
  "finance_officer",
  "manager",
  "campus_admin",
  "university_staff",
];
