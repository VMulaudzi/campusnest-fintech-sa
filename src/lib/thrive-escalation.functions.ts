import { createServerFn } from "@tanstack/react-start";
import { requireSessionAuth } from "@/lib/session-auth-middleware";

/** Runs the Thrive alert notification/escalation sweep on demand (support staff only). */
export const runThriveEscalationNow = createServerFn({ method: "POST" })
  .middleware([requireSessionAuth])
  .handler(async ({ context }) => {
    const { supabase } = context as { supabase: any };
    const { data: allowed, error: roleError } = await supabase.rpc("can_manage_support");
    if (roleError) throw new Error(roleError.message);
    if (!allowed) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runThriveEscalation } = await import("@/lib/thrive-escalation.server");
    return await runThriveEscalation(supabaseAdmin, { limit: 100 });
  });
