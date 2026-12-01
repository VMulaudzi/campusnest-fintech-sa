import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, unauthenticated } from "../supabase";

export default defineTool({
  name: "list_room_allocations",
  title: "List room allocations",
  description:
    "List room allocations (room, bed, lease dates, rate, status) visible to the signed-in user.",
  inputSchema: {
    status: z.string().trim().min(1).nullable().describe("Optional allocation status filter, e.g. active."),
    limit: z.number().int().min(1).max(100).nullable().describe("Max rows to return (default 25)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ status, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return unauthenticated();
    const supabase = supabaseForUser(ctx);
    let query = supabase
      .from("allocations")
      .select("id,room_id,bed_label,student_id,application_id,lease_start,lease_end,monthly_rate,status,created_at")
      .order("created_at", { ascending: false })
      .limit(limit ?? 25);
    if (status) query = query.eq("status", status as never);

    const { data, error } = await query;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? [], null, 2) }],
      structuredContent: { allocations: data ?? [] },
    };
  },
});
