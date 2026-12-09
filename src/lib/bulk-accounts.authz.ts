import { assertAnyRole } from "@/lib/authz";
import type { AppRole } from "@/lib/rbac";

type RpcClient = {
  rpc: (
    fn: "has_role",
    args: { _user_id: string; _role: AppRole },
  ) => PromiseLike<{ data: unknown }>;
};

/** Only super admins and campus admins may mint bulk sign-in accounts. */
export async function assertBulkAccountAdmin(supabase: RpcClient, userId: string) {
  await assertAnyRole(
    supabase as never,
    userId,
    ["campus_admin"],
    "Only super admins and campus admins can create bulk sign-in accounts.",
  );
}
