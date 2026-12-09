import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, unauthenticated } from "../supabase";

export default defineTool({
  name: "list_maintenance_requests",
  title: "List maintenance requests",
  description:
    "List maintenance requests the signed-in user can see, newest first. Optionally filter by status or category.",
  inputSchema: {
    status: z
      .enum(["open", "acknowledged", "in_progress", "completed", "closed", "cancelled"])
      .nullable()
      .describe("Optional status filter."),
    category: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .describe("Optional trade/category filter, e.g. electrical."),
    limit: z.number().int().min(1).max(100).nullable().describe("Max rows to return (default 25)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ status, category, limit }, ctx) => {
    if (!ctx.isAuthenticated()) return unauthenticated();
    const supabase = supabaseForUser(ctx);
    let query = supabase
      .from("maintenance_requests")
      .select(
        "id,title,description,category,priority,status,area_type,common_area,room_id,accommodation_id,reporter_name,reporter_role,due_at,created_at,completed_at",
      )
      .order("created_at", { ascending: false })
      .limit(limit ?? 25);
    if (status) query = query.eq("status", status);
    if (category) query = query.eq("category", category);

    const { data, error } = await query;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? [], null, 2) }],
      structuredContent: { requests: data ?? [] },
    };
  },
});
